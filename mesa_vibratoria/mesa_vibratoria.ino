/*
  MESA VIBRATORIA - Arduino UNO + TB6600 + NEMA 23
  Version adaptada: STEP en D10 y ENA sin conectar.

  Entradas:
    A0 = RV1 frecuencia 0..5 Hz (pasos de 0.1 Hz)
    A1 = RV2 amplitud 5..20 mm (semicarrera)
    D2 = S3 START (NA a GND)
    D3 = FC1 izquierda (NC a GND)
    D4 = FC2 derecha (NC a GND)
    D5 = contacto auxiliar NA del paro S2 (a GND al pulsar)

  Salidas:
    D10 = TB6600 PUL+
    D8  = TB6600 DIR+
    PUL- y DIR- = GND de señales Arduino
    ENA+ y ENA- = SIN CONECTAR (driver habilitado por defecto, si el modelo lo permite)

  I2C:
    LCD 16x2 = 0x27
    MPU6050 de la mesa = 0x68 (AD0 a GND)
    MPU6050 de la maqueta = 0x69 (AD0 a 3.3V), opcional; no se lee en esta version.

  Transmision:
    GT2 20T = 40 mm por revolucion.
    Driver a 1600 pulsos/rev => 40 pulsos/mm.
    Un pulso equivale a 0.025 mm.

  IMPORTANTE:
    - La mesa debe tener topes fisicos y finales de carrera NC.
    - El paro de emergencia debe cortar fisicamente los 24 V del driver.
    - El limite de aceleracion programado es 10 m/s^2.
    - Verificar la polaridad de ENA del TB6600 antes de operar con carga.

  Placa: Arduino UNO (ATmega328P). No compila para ESP32, UNO R4, Nano Every, etc.
  Libreria LCD: "LiquidCrystal I2C" de Frank de Brabander (usa lcd.init()).
*/

#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <avr/interrupt.h>
#include <avr/pgmspace.h>
#include <math.h>
#include <stdlib.h>
#include <string.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);

// ---------------- PINES ----------------
const uint8_t PIN_STEP   = 10;  // PB2 en Arduino UNO (ATmega328P)
const uint8_t PIN_DIR    = 8;   // PB0 en Arduino UNO (ATmega328P)
const uint8_t PIN_START  = 2;
const uint8_t PIN_FC_LEFT  = 3;
const uint8_t PIN_FC_RIGHT = 4;
const uint8_t PIN_ESTOP = 5;
const uint8_t PIN_POT_FREQ = A0;
const uint8_t PIN_POT_AMP  = A1;

// ---------------- PARAMETROS MECANICOS ----------------
const float STEPS_PER_MM = 40.0f;  // 1600 pulsos/rev / 40 mm/rev
const float FREQ_MAX_HZ = 5.0f;
const float FREQ_RES_HZ = 0.1f;
const float FREQ_RAMP_HZ_S = 0.5f;  // rampa del informe
const float AMP_MIN_MM = 5.0f;
const float AMP_MAX_MM = 20.0f;     // semicarrera solicitada por RV2
const float ACC_LIMIT_M_S2 = 10.0f;
const float G0 = 9.80665f;
const float PI_F = 3.14159265f;
const float MECH_MARGIN_MM = 4.0f; // margen frente a finales de carrera
const int32_t HOME_BACKOFF_STEPS = 200L; // 5 mm
const int32_t MIN_HOME_SPAN_STEPS = 800L; // 20 mm minimo entre finales

// Temporizador: 16 MHz / 8 / (99 + 1) = 20 kHz
const uint32_t TIMER_HZ = 20000UL;
const uint8_t STEP_INTERVAL_SINE = 1;    // hasta 20 kHz; demanda max. ~12.6 kHz
const uint8_t STEP_INTERVAL_RETURN = 20; // 1000 pasos/s para volver al centro
const uint8_t STEP_INTERVAL_HOME = 40;   // 500 pasos/s durante referenciado

// ---------------- ORIGEN DE FRECUENCIA Y AMPLITUD ----------------
// true  = se usa el potenciometro (RV1 para frecuencia, RV2 para amplitud).
// false = se usa el valor de abajo, que tambien se cambia desde el Monitor Serial.
const bool USAR_POT_FRECUENCIA = false;
const bool USAR_POT_AMPLITUD   = true;

float frecuenciaFijaHz = 2.0f;   // frecuencia al encender (0..FREQ_MAX_HZ)
float amplitudFijaMm   = 10.0f;  // amplitud al encender (AMP_MIN_MM..AMP_MAX_MM)

// ---------------- MPU6050 ----------------
const uint8_t MPU_TABLE_ADDR = 0x68;
const float MPU_LSB_PER_G = 16384.0f; // acelerometro en +/-2g
bool mpuTableOK = false;
int32_t mpuAxOffset = 0;
float gPeakWindow = 0.0f;
float gMeasuredDisplay = 0.0f;

// ---------------- CONTROL DE MOVIMIENTO ----------------
enum MotionMode : uint8_t { MODE_TARGET = 0, MODE_SINE = 1 };
volatile uint8_t motionMode = MODE_TARGET;
volatile int32_t motorPositionSteps = 0;
volatile int32_t targetPositionSteps = 0;
volatile int32_t centerPositionSteps = 0;
volatile uint32_t phaseAccumulator = 0;
volatile uint32_t phaseIncrement = 0;
volatile int16_t amplitudeSteps = 0;
volatile uint8_t stepIntervalTicks = STEP_INTERVAL_HOME;

// Tabla seno Q15 de 256 puntos.
const int16_t sineTable[256] PROGMEM = {
  0, 804, 1608, 2410, 3212, 4011, 4808, 5602,
  6393, 7179, 7962, 8739, 9512, 10278, 11039, 11793,
  12539, 13279, 14010, 14732, 15446, 16151, 16846, 17530,
  18204, 18868, 19519, 20159, 20787, 21403, 22005, 22594,
  23170, 23731, 24279, 24811, 25329, 25832, 26319, 26790,
  27245, 27683, 28105, 28510, 28898, 29268, 29621, 29956,
  30273, 30571, 30852, 31113, 31356, 31580, 31785, 31971,
  32137, 32285, 32412, 32521, 32609, 32678, 32728, 32757,
  32767, 32757, 32728, 32678, 32609, 32521, 32412, 32285,
  32137, 31971, 31785, 31580, 31356, 31113, 30852, 30571,
  30273, 29956, 29621, 29268, 28898, 28510, 28105, 27683,
  27245, 26790, 26319, 25832, 25329, 24811, 24279, 23731,
  23170, 22594, 22005, 21403, 20787, 20159, 19519, 18868,
  18204, 17530, 16846, 16151, 15446, 14732, 14010, 13279,
  12539, 11793, 11039, 10278, 9512, 8739, 7962, 7179,
  6393, 5602, 4808, 4011, 3212, 2410, 1608, 804,
  0, -804, -1608, -2410, -3212, -4011, -4808, -5602,
  -6393, -7179, -7962, -8739, -9512, -10278, -11039, -11793,
  -12539, -13279, -14010, -14732, -15446, -16151, -16846, -17530,
  -18204, -18868, -19519, -20159, -20787, -21403, -22005, -22594,
  -23170, -23731, -24279, -24811, -25329, -25832, -26319, -26790,
  -27245, -27683, -28105, -28510, -28898, -29268, -29621, -29956,
  -30273, -30571, -30852, -31113, -31356, -31580, -31785, -31971,
  -32137, -32285, -32412, -32521, -32609, -32678, -32728, -32757,
  -32767, -32757, -32728, -32678, -32609, -32521, -32412, -32285,
  -32137, -31971, -31785, -31580, -31356, -31113, -30852, -30571,
  -30273, -29956, -29621, -29268, -28898, -28510, -28105, -27683,
  -27245, -26790, -26319, -25832, -25329, -24811, -24279, -23731,
  -23170, -22594, -22005, -21403, -20787, -20159, -19519, -18868,
  -18204, -17530, -16846, -16151, -15446, -14732, -14010, -13279,
  -12539, -11793, -11039, -10278, -9512, -8739, -7962, -7179,
  -6393, -5602, -4808, -4011, -3212, -2410, -1608, -804,
};

static inline int16_t fastSinQ15(uint32_t phase) {
  uint8_t index = (uint8_t)(phase >> 24);
  uint16_t fraction = (uint16_t)((phase >> 8) & 0xFFFF);
  int16_t y0 = (int16_t)pgm_read_word(&sineTable[index]);
  int16_t y1 = (int16_t)pgm_read_word(&sineTable[(uint8_t)(index + 1)]);
  int32_t delta = (int32_t)y1 - (int32_t)y0;
  return (int16_t)(y0 + ((delta * (int32_t)fraction) >> 16));
}

// Timer1: genera la posicion sinusoidal y los pulsos del TB6600.
ISR(TIMER1_COMPA_vect) {
  static uint8_t waitTicks = 0;
  static int8_t lastDirection = 0;

  if (waitTicks > 0) {
    waitTicks--;
    return;
  }

  int32_t target;
  if (motionMode == MODE_SINE) {
    phaseAccumulator += phaseIncrement;
    int16_t s = fastSinQ15(phaseAccumulator);
    int32_t offset = ((int32_t)s * (int32_t)amplitudeSteps) >> 15;
    target = centerPositionSteps + offset;
    targetPositionSteps = target;
  } else {
    target = targetPositionSteps;
  }

  int32_t position = motorPositionSteps;
  if (target == position) return;

  int8_t direction = (target > position) ? 1 : -1;

  // D8 cambia de estado y se espera un ciclo completo (50 us)
  // antes de enviar el siguiente pulso STEP.
  if (direction != lastDirection) {
    if (direction > 0) PORTB |= _BV(PB0);
    else               PORTB &= ~_BV(PB0);
    lastDirection = direction;
    waitTicks = 1;
    return;
  }

  // Pulso STEP de 5 us en D10 (PB2).
  PORTB |= _BV(PB2);
  delayMicroseconds(5);
  PORTB &= ~_BV(PB2);

  motorPositionSteps += direction;
  uint8_t interval = stepIntervalTicks;
  if (interval < 1) interval = 1;
  waitTicks = interval - 1;
}

// ---------------- ESTADOS Y PROTECCIONES ----------------
enum HomeState : uint8_t {
  HS_SEEK_LEFT,
  HS_BACKOFF_LEFT,
  HS_SEEK_RIGHT,
  HS_BACKOFF_RIGHT,
  HS_GO_CENTER,
  HS_READY,
  HS_FAULT
};

// Fault codes
const uint8_t FAULT_NONE = 0;
const uint8_t FAULT_ESTOP = 1;
const uint8_t FAULT_SWITCH_OPEN_AT_BOOT = 2;
const uint8_t FAULT_HOME_TIMEOUT = 3;
const uint8_t FAULT_TRAVEL_TOO_SHORT = 4;
const uint8_t FAULT_LIMIT_DURING_RUN = 5;
const uint8_t FAULT_BACKOFF_FAILED = 6;

HomeState homeState = HS_SEEK_LEFT;
uint8_t faultCode = FAULT_NONE;
bool homed = false;
bool runEnabled = false;
int32_t leftLimitSteps = 0;
int32_t rightLimitSteps = 0;
int32_t backoffTargetSteps = 0;
float maxMechanicalAmplitudeMm = 0.0f;
unsigned long stateStartedMs = 0;

float targetFrequencyHz = 0.0f;
float currentFrequencyHz = 0.0f;
float requestedAmplitudeMm = 5.0f;
float effectiveAmplitudeMm = 5.0f;
float theoreticalG = 0.0f;

unsigned long lastControlMs = 0;
unsigned long lastSensorMs = 0;
unsigned long lastLcdMs = 0;
unsigned long lastSerialMs = 0;

// ---------------- FUNCIONES ATOMICAS ----------------
int32_t getPositionSteps() {
  noInterrupts();
  int32_t value = motorPositionSteps;
  interrupts();
  return value;
}

int32_t getCenterSteps() {
  noInterrupts();
  int32_t value = centerPositionSteps;
  interrupts();
  return value;
}

void setTargetSteps(int32_t value) {
  noInterrupts();
  targetPositionSteps = value;
  interrupts();
}

void setCenterSteps(int32_t value) {
  noInterrupts();
  centerPositionSteps = value;
  interrupts();
}

void setPhaseIncrement(uint32_t value) {
  noInterrupts();
  phaseIncrement = value;
  interrupts();
}

void resetPhase() {
  noInterrupts();
  phaseAccumulator = 0;
  interrupts();
}

void setAmplitudeSteps(uint16_t value) {
  noInterrupts();
  amplitudeSteps = (int16_t)value;
  interrupts();
}

void setStepInterval(uint8_t value) {
  noInterrupts();
  stepIntervalTicks = value;
  interrupts();
}

void setMotionMode(uint8_t value) {
  noInterrupts();
  motionMode = value;
  interrupts();
}

void latchFault(uint8_t code) {
  faultCode = code;
  homeState = HS_FAULT;
  runEnabled = false;
  setPhaseIncrement(0);
  setMotionMode(MODE_TARGET);
  setTargetSteps(getPositionSteps());
  // ENA no se utiliza. El paro de emergencia debe cortar fisicamente
  // la alimentacion de 24 V del driver mediante su circuito de seguridad.
}

const char* faultText() {
  switch (faultCode) {
    case FAULT_ESTOP: return "PARO EMERG.";
    case FAULT_SWITCH_OPEN_AT_BOOT: return "REVISAR FC";
    case FAULT_HOME_TIMEOUT: return "HOME TIMEOUT";
    case FAULT_TRAVEL_TOO_SHORT: return "RECORRIDO CORTO";
    case FAULT_LIMIT_DURING_RUN: return "LIMITE ACTIVO";
    case FAULT_BACKOFF_FAILED: return "FC ATASCADO";
    default: return "FALLO";
  }
}

// ---------------- POTENCIOMETROS ----------------
uint16_t readAnalogAverage(uint8_t pin) {
  uint32_t sum = 0;
  for (uint8_t i = 0; i < 8; i++) sum += analogRead(pin);
  return (uint16_t)(sum / 8);
}

float readFrequencyPot() {
  uint16_t raw = readAnalogAverage(PIN_POT_FREQ);
  float hz = ((float)raw / 1023.0f) * FREQ_MAX_HZ;
  hz = roundf(hz / FREQ_RES_HZ) * FREQ_RES_HZ;
  if (hz < 0.05f) hz = 0.0f;
  if (hz > FREQ_MAX_HZ) hz = FREQ_MAX_HZ;
  return hz;
}

float readAmplitudePot() {
  uint16_t raw = readAnalogAverage(PIN_POT_AMP);
  return AMP_MIN_MM + ((float)raw / 1023.0f) * (AMP_MAX_MM - AMP_MIN_MM);
}

float approachFloat(float value, float target, float maxChange) {
  if (target > value) return min(target, value + maxChange);
  if (target < value) return max(target, value - maxChange);
  return value;
}

// ---------------- MPU6050 POR I2C ----------------
bool mpuWriteRegister(uint8_t address, uint8_t reg, uint8_t value) {
  Wire.beginTransmission(address);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}

bool mpuReadAx(uint8_t address, int16_t &ax) {
  Wire.beginTransmission(address);
  Wire.write(0x3B); // ACCEL_XOUT_H
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(address, (uint8_t)2, (uint8_t)true) != 2) return false;
  ax = (int16_t)(((uint16_t)Wire.read() << 8) | (uint16_t)Wire.read());
  return true;
}

bool initMPU6050(uint8_t address) {
  Wire.beginTransmission(address);
  if (Wire.endTransmission() != 0) return false;
  if (!mpuWriteRegister(address, 0x6B, 0x00)) return false; // salir de sleep
  mpuWriteRegister(address, 0x1C, 0x00); // +/-2 g
  mpuWriteRegister(address, 0x1A, 0x03); // filtro digital ~44 Hz
  delay(50);
  return true;
}

void calibrateMPU6050() {
  if (!initMPU6050(MPU_TABLE_ADDR)) {
    mpuTableOK = false;
    return;
  }
  int32_t sum = 0;
  uint16_t count = 0;
  for (uint16_t i = 0; i < 250; i++) {
    int16_t ax;
    if (mpuReadAx(MPU_TABLE_ADDR, ax)) {
      sum += ax;
      count++;
    }
    delay(3);
  }
  if (count > 200) {
    mpuAxOffset = sum / count;
    mpuTableOK = true;
  } else {
    mpuTableOK = false;
  }
}

void sampleMPU6050() {
  if (!mpuTableOK) return;
  unsigned long now = millis();
  if (now - lastSensorMs < 5) return; // 200 muestras/s
  lastSensorMs = now;

  int16_t ax;
  if (mpuReadAx(MPU_TABLE_ADDR, ax)) {
    float gx = fabsf(((float)ax - (float)mpuAxOffset) / MPU_LSB_PER_G);
    if (gx > gPeakWindow) gPeakWindow = gx;
  }
}

// ---------------- HOMING CON FC1 Y FC2 ----------------
void startHoming() {
  homed = false;
  homeState = HS_SEEK_LEFT;
  stateStartedMs = millis();
  setMotionMode(MODE_TARGET);
  setStepInterval(STEP_INTERVAL_HOME);
  setTargetSteps(-1000000L); // buscar FC1 hacia la izquierda
}

void updateHoming() {
  if (homeState == HS_READY || homeState == HS_FAULT) return;

  if (digitalRead(PIN_ESTOP) == LOW) {
    latchFault(FAULT_ESTOP);
    return;
  }

  unsigned long now = millis();
  int32_t pos = getPositionSteps();

  switch (homeState) {
    case HS_SEEK_LEFT:
      if (now - stateStartedMs > 60000UL) {
        latchFault(FAULT_HOME_TIMEOUT);
      } else if (digitalRead(PIN_FC_RIGHT) == HIGH) {
        latchFault(FAULT_SWITCH_OPEN_AT_BOOT);
      } else if (digitalRead(PIN_FC_LEFT) == HIGH) {
        leftLimitSteps = pos;
        backoffTargetSteps = leftLimitSteps + HOME_BACKOFF_STEPS;
        setTargetSteps(backoffTargetSteps);
        homeState = HS_BACKOFF_LEFT;
        stateStartedMs = now;
      }
      break;

    case HS_BACKOFF_LEFT:
      if (now - stateStartedMs > 5000UL) {
        latchFault(FAULT_BACKOFF_FAILED);
      } else if (digitalRead(PIN_FC_RIGHT) == HIGH) {
        latchFault(FAULT_SWITCH_OPEN_AT_BOOT);
      } else if (digitalRead(PIN_FC_LEFT) == LOW && pos >= backoffTargetSteps) {
        setTargetSteps(1000000L); // buscar FC2 hacia la derecha
        homeState = HS_SEEK_RIGHT;
        stateStartedMs = now;
      }
      break;

    case HS_SEEK_RIGHT:
      if (now - stateStartedMs > 60000UL) {
        latchFault(FAULT_HOME_TIMEOUT);
      } else if (digitalRead(PIN_FC_LEFT) == HIGH) {
        latchFault(FAULT_BACKOFF_FAILED);
      } else if (digitalRead(PIN_FC_RIGHT) == HIGH) {
        rightLimitSteps = pos;
        if ((rightLimitSteps - leftLimitSteps) < MIN_HOME_SPAN_STEPS) {
          latchFault(FAULT_TRAVEL_TOO_SHORT);
        } else {
          backoffTargetSteps = rightLimitSteps - HOME_BACKOFF_STEPS;
          setTargetSteps(backoffTargetSteps);
          homeState = HS_BACKOFF_RIGHT;
          stateStartedMs = now;
        }
      }
      break;

    case HS_BACKOFF_RIGHT:
      if (now - stateStartedMs > 5000UL) {
        latchFault(FAULT_BACKOFF_FAILED);
      } else if (digitalRead(PIN_FC_LEFT) == HIGH) {
        latchFault(FAULT_BACKOFF_FAILED);
      } else if (digitalRead(PIN_FC_RIGHT) == LOW && pos <= backoffTargetSteps) {
        int32_t center = (leftLimitSteps + rightLimitSteps) / 2L;
        setCenterSteps(center);
        setTargetSteps(center);
        homeState = HS_GO_CENTER;
        stateStartedMs = now;
      }
      break;

    case HS_GO_CENTER: {
      int32_t center = getCenterSteps();
      if (now - stateStartedMs > 15000UL) {
        latchFault(FAULT_HOME_TIMEOUT);
      } else if (labs(pos - center) <= 1) {
        float leftHalfMm = (float)(center - leftLimitSteps) / STEPS_PER_MM;
        float rightHalfMm = (float)(rightLimitSteps - center) / STEPS_PER_MM;
        maxMechanicalAmplitudeMm = min(leftHalfMm, rightHalfMm) - MECH_MARGIN_MM;
        if (maxMechanicalAmplitudeMm < AMP_MIN_MM) {
          latchFault(FAULT_TRAVEL_TOO_SHORT);
        } else {
          maxMechanicalAmplitudeMm = min(maxMechanicalAmplitudeMm, AMP_MAX_MM);
          setTargetSteps(center);
          setStepInterval(STEP_INTERVAL_SINE);
          homeState = HS_READY;
          homed = true;
        }
      }
      break;
    }

    default:
      break;
  }
}

// ---------------- CONTROL DE FRECUENCIA Y AMPLITUD ----------------
void updateMotionControl() {
  if (!homed || homeState != HS_READY || faultCode != FAULT_NONE) return;

  unsigned long now = millis();
  if (now - lastControlMs < 20) return;
  float dt = (now - lastControlMs) / 1000.0f;
  lastControlMs = now;
  if (dt > 0.1f) dt = 0.1f;

  float potFrequency = USAR_POT_FRECUENCIA ? readFrequencyPot() : frecuenciaFijaHz;
  targetFrequencyHz = runEnabled ? potFrequency : 0.0f;
  currentFrequencyHz = approachFloat(currentFrequencyHz, targetFrequencyHz,
                                     FREQ_RAMP_HZ_S * dt);

  requestedAmplitudeMm = USAR_POT_AMPLITUD ? readAmplitudePot() : amplitudFijaMm;

  // Limite mecanico obtenido al medir el recorrido entre FC1 y FC2.
  float safeAmplitudeMm = min(requestedAmplitudeMm, maxMechanicalAmplitudeMm);

  // a_max = A * (2*pi*f)^2. A se expresa en metros.
  // Amax(mm) = 1000 * 10 / (2*pi*f)^2 = 10000 / (2*pi*f)^2.
  if (currentFrequencyHz > 0.05f) {
    float omega = 2.0f * PI_F * currentFrequencyHz;
    float accelerationLimitedAmp = 1000.0f * ACC_LIMIT_M_S2 / (omega * omega);
    safeAmplitudeMm = min(safeAmplitudeMm, accelerationLimitedAmp);
  }

  // Aumentar amplitud suavemente; si hay que reducir por seguridad, reducir de inmediato.
  if (safeAmplitudeMm < effectiveAmplitudeMm) {
    effectiveAmplitudeMm = safeAmplitudeMm;
  } else {
    effectiveAmplitudeMm = min(safeAmplitudeMm, effectiveAmplitudeMm + 5.0f * dt);
  }

  uint16_t ampSteps = (uint16_t)lroundf(effectiveAmplitudeMm * STEPS_PER_MM);
  setAmplitudeSteps(ampSteps);

  if (currentFrequencyHz >= 0.05f) {
    // Si se acaba de reanudar, primero regresar al centro antes de iniciar el seno.
    if (motionMode != MODE_SINE) {
      int32_t pos = getPositionSteps();
      int32_t center = getCenterSteps();
      if (labs(pos - center) <= 1) {
        resetPhase();
        setStepInterval(STEP_INTERVAL_SINE);
        setMotionMode(MODE_SINE);
      } else {
        setMotionMode(MODE_TARGET);
        setTargetSteps(center);
        setStepInterval(STEP_INTERVAL_RETURN);
      }
    }

    if (motionMode == MODE_SINE) {
      uint32_t inc = (uint32_t)(currentFrequencyHz * 214748.3648f); // 2^32 / 20000
      setPhaseIncrement(inc);
    } else {
      setPhaseIncrement(0);
    }
  } else {
    // Al llevar la frecuencia a cero, volver al centro lentamente.
    setPhaseIncrement(0);
    if (motionMode == MODE_SINE) {
      resetPhase();
      setMotionMode(MODE_TARGET);
      setTargetSteps(getCenterSteps());
      setStepInterval(STEP_INTERVAL_RETURN);
    } else {
      setTargetSteps(getCenterSteps());
      if (labs(getPositionSteps() - getCenterSteps()) <= 1) {
        setStepInterval(STEP_INTERVAL_SINE);
      } else {
        setStepInterval(STEP_INTERVAL_RETURN);
      }
    }
  }

  if (currentFrequencyHz < 0.05f) theoreticalG = 0.0f;
  else {
    float omega = 2.0f * PI_F * currentFrequencyHz;
    theoreticalG = ((effectiveAmplitudeMm / 1000.0f) * omega * omega) / G0;
  }
}

// ---------------- BOTON START ----------------
void updateStartButton() {
  static bool lastReading = HIGH;
  static bool stableState = HIGH;
  static unsigned long changedAt = 0;

  bool reading = digitalRead(PIN_START);
  unsigned long now = millis();
  if (reading != lastReading) {
    lastReading = reading;
    changedAt = now;
  }
  if ((now - changedAt) > 35 && reading != stableState) {
    stableState = reading;
    if (stableState == LOW && homeState == HS_READY && faultCode == FAULT_NONE) {
      runEnabled = !runEnabled;
    }
  }
}

// ---------------- COMANDOS DESDE EL MONITOR SERIAL ----------------
// Monitor Serial a 115200 baudios, con "Nueva linea" activado.
//   3.5   o  f3.5  -> frecuencia 3.5 Hz
//   a12          -> amplitud 12 mm (solo si USAR_POT_AMPLITUD = false)
//   i            -> iniciar (igual que pulsar START)
//   p            -> parar (vuelve al centro con rampa)
//   ?            -> ayuda y valores actuales
bool serialPaused = false;  // 'h' pausa/reanuda la linea de datos CSV

void printHelp() {
  Serial.println(F("--- MESA VIBRATORIA ---"));
  Serial.println(F("3.5 o f3.5 : frecuencia en Hz"));
  Serial.println(F("a12        : amplitud en mm"));
  Serial.println(F("i / p      : iniciar / parar"));
  Serial.println(F("h          : pausar/reanudar datos"));
  Serial.print(F("Frecuencia fijada: "));
  Serial.print(frecuenciaFijaHz, 2);
  Serial.print(F(" Hz  (max "));
  Serial.print(FREQ_MAX_HZ, 1);
  Serial.println(F(" Hz)"));
  Serial.print(F("Amplitud fijada: "));
  Serial.print(amplitudFijaMm, 1);
  Serial.println(F(" mm"));
  if (USAR_POT_FRECUENCIA) Serial.println(F("AVISO: frecuencia por potenciometro (USAR_POT_FRECUENCIA = true)"));
  if (USAR_POT_AMPLITUD) Serial.println(F("Nota: amplitud por potenciometro RV2"));
}

void handleCommand(char *cmd) {
  while (*cmd == ' ') cmd++;
  if (*cmd == '\0') return;

  char c = *cmd;
  if (c >= 'A' && c <= 'Z') c = c - 'A' + 'a';

  if (c == '?') { printHelp(); return; }
  if (c == 'h') { serialPaused = !serialPaused; return; }

  if (c == 'i') {
    if (homeState == HS_READY && faultCode == FAULT_NONE) {
      runEnabled = true;
      Serial.println(F("OK: INICIADO"));
    } else {
      Serial.println(F("ERROR: la mesa no esta lista (referenciando o en fallo)"));
    }
    return;
  }
  if (c == 'p') {
    runEnabled = false;
    Serial.println(F("OK: PARADO"));
    return;
  }

  if (c == 'a') {
    float mm = atof(cmd + 1);
    if (mm < AMP_MIN_MM) mm = AMP_MIN_MM;
    if (mm > AMP_MAX_MM) mm = AMP_MAX_MM;
    amplitudFijaMm = mm;
    Serial.print(F("OK: amplitud = "));
    Serial.print(amplitudFijaMm, 1);
    Serial.println(F(" mm"));
    if (USAR_POT_AMPLITUD) Serial.println(F("AVISO: se ignora, USAR_POT_AMPLITUD = true"));
    return;
  }

  // "f3.5" o simplemente "3.5"
  if (c == 'f') cmd++;
  if ((*cmd >= '0' && *cmd <= '9') || *cmd == '.' || *cmd == ' ') {
    float hz = atof(cmd);
    hz = roundf(hz / FREQ_RES_HZ) * FREQ_RES_HZ;
    if (hz < 0.0f) hz = 0.0f;
    if (hz > FREQ_MAX_HZ) hz = FREQ_MAX_HZ;
    frecuenciaFijaHz = hz;
    Serial.print(F("OK: frecuencia = "));
    Serial.print(frecuenciaFijaHz, 2);
    Serial.println(F(" Hz"));
    if (USAR_POT_FRECUENCIA) Serial.println(F("AVISO: se ignora, USAR_POT_FRECUENCIA = true"));
    return;
  }

  Serial.println(F("Comando no reconocido. Escribe ? para ayuda."));
}

void readSerialCommands() {
  static char buffer[20];
  static uint8_t len = 0;

  while (Serial.available() > 0) {
    char ch = (char)Serial.read();
    if (ch == '\n' || ch == '\r') {
      buffer[len] = '\0';
      handleCommand(buffer);
      len = 0;
    } else if (len < sizeof(buffer) - 1) {
      buffer[len++] = ch;
    }
  }
}

// ---------------- LCD Y MONITOR SERIAL ----------------
void printLCDLine(uint8_t row, const char *text) {
  lcd.setCursor(0, row);
  uint8_t i = 0;
  while (text[i] != '\0' && i < 16) {
    lcd.print(text[i]);
    i++;
  }
  while (i < 16) {
    lcd.print(' ');
    i++;
  }
}

void updateDisplay() {
  unsigned long now = millis();
  if (now - lastLcdMs < 250) return;
  lastLcdMs = now;

  if (homeState == HS_FAULT) {
    printLCDLine(0, "MESA: ERROR");
    printLCDLine(1, faultText());
    return;
  }

  if (!homed) {
    printLCDLine(0, "REFERENCIANDO");
    switch (homeState) {
      case HS_SEEK_LEFT: printLCDLine(1, "BUSCANDO FC1"); break;
      case HS_BACKOFF_LEFT: printLCDLine(1, "LIBERANDO FC1"); break;
      // ===== A PARTIR DE AQUI: parte que faltaba en el codigo pegado =====
      case HS_SEEK_RIGHT: printLCDLine(1, "BUSCANDO FC2"); break;
      case HS_BACKOFF_RIGHT: printLCDLine(1, "LIBERANDO FC2"); break;
      case HS_GO_CENTER: printLCDLine(1, "YENDO AL CENTRO"); break;
      default: printLCDLine(1, ""); break;
    }
    return;
  }

  // dtostrf porque snprintf de AVR no soporta %f.
  char line[17];
  char fBuf[8], aBuf[8], tBuf[8], mBuf[8];

  // Fila 0: "F2.5Hz A12.0mm"
  dtostrf(currentFrequencyHz, 3, 1, fBuf);
  dtostrf(effectiveAmplitudeMm, 4, 1, aBuf);
  snprintf(line, sizeof(line), "F%sHz A%smm", fBuf, aBuf);
  printLCDLine(0, line);

  // Fila 1: "RUN T0.25 M0.24g" (T = teorica, M = medida por MPU6050)
  dtostrf(theoreticalG, 4, 2, tBuf);
  if (mpuTableOK) dtostrf(gMeasuredDisplay, 4, 2, mBuf);
  else strcpy(mBuf, " -- ");
  snprintf(line, sizeof(line), "%s T%s M%sg", runEnabled ? "RUN" : "STP", tBuf, mBuf);
  printLCDLine(1, line);
}

void updateSerial() {
  unsigned long now = millis();
  if (now - lastSerialMs < 200) return;
  lastSerialMs = now;

  // Pico medido en la ultima ventana de 200 ms.
  gMeasuredDisplay = gPeakWindow;
  gPeakWindow = 0.0f;
  if (serialPaused) return;

  // CSV: estado,run,f_Hz,A_mm,g_teorica,g_medida,pos_mm
  Serial.print(homeState);
  Serial.print(',');
  Serial.print(runEnabled ? 1 : 0);
  Serial.print(',');
  Serial.print(currentFrequencyHz, 2);
  Serial.print(',');
  Serial.print(effectiveAmplitudeMm, 2);
  Serial.print(',');
  Serial.print(theoreticalG, 3);
  Serial.print(',');
  Serial.print(gMeasuredDisplay, 3);
  Serial.print(',');
  Serial.println((float)(getPositionSteps() - getCenterSteps()) / STEPS_PER_MM, 2);
}

// ---------------- PROTECCIONES EN MARCHA ----------------
void checkSafety() {
  if (faultCode != FAULT_NONE) return;

  if (digitalRead(PIN_ESTOP) == LOW) {
    latchFault(FAULT_ESTOP);
    return;
  }

  // Con la mesa referenciada, ningun final de carrera debe abrirse.
  if (homeState == HS_READY &&
      (digitalRead(PIN_FC_LEFT) == HIGH || digitalRead(PIN_FC_RIGHT) == HIGH)) {
    latchFault(FAULT_LIMIT_DURING_RUN);
  }
}

// ---------------- TIMER1 A 20 kHz ----------------
void setupTimer1() {
  noInterrupts();
  TCCR1A = 0;
  TCCR1B = 0;
  TCNT1 = 0;
  OCR1A = 99;                          // 16 MHz / 8 / (99 + 1) = 20 kHz
  TCCR1B = _BV(WGM12) | _BV(CS11);     // modo CTC, prescaler 8
  TIMSK1 = _BV(OCIE1A);
  interrupts();
}

// ---------------- SETUP Y LOOP ----------------
void setup() {
  pinMode(PIN_STEP, OUTPUT);
  pinMode(PIN_DIR, OUTPUT);
  digitalWrite(PIN_STEP, LOW);
  digitalWrite(PIN_DIR, LOW);

  pinMode(PIN_START, INPUT_PULLUP);
  pinMode(PIN_FC_LEFT, INPUT_PULLUP);
  pinMode(PIN_FC_RIGHT, INPUT_PULLUP);
  pinMode(PIN_ESTOP, INPUT_PULLUP);

  Serial.begin(115200);
  Wire.begin();

  lcd.init();          // en otras librerias LiquidCrystal_I2C es lcd.begin();
  lcd.backlight();
  printLCDLine(0, "MESA VIBRATORIA");
  printLCDLine(1, "CALIBRANDO MPU");

  // La mesa debe estar quieta durante la calibracion (~1 s).
  calibrateMPU6050();
  if (!mpuTableOK) {
    printLCDLine(1, "MPU NO DETECTADO");
    delay(1000);
  }

  setupTimer1();

  if (digitalRead(PIN_ESTOP) == LOW) {
    latchFault(FAULT_ESTOP);
  } else if (digitalRead(PIN_FC_LEFT) == HIGH && digitalRead(PIN_FC_RIGHT) == HIGH) {
    // Ambos NC abiertos a la vez: cable suelto o finales mal conectados.
    latchFault(FAULT_SWITCH_OPEN_AT_BOOT);
  } else {
    startHoming();
  }

  lastControlMs = millis();
  printHelp();
}

void loop() {
  checkSafety();
  updateHoming();
  updateStartButton();
  readSerialCommands();
  updateMotionControl();
  sampleMPU6050();
  updateDisplay();
  updateSerial();
  // Un fallo queda enclavado: hay que pulsar RESET del Arduino para rearmar.
}
