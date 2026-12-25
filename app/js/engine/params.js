// Every weight and constant of the model. They are assumptions of the game, not
// measurements; the «Supuestos» panel lists all of them with these labels.
export const PARAMS = {
  // Ground
  perActive: { value: 0.6, label: 'Fracción del personal en activo que combate en tierra' },
  perReserve: { value: 0.25, label: 'Puntos de tierra por reservista movilizado' },
  perParamilitary: { value: 0.1, label: 'Puntos de tierra por paramilitar' },
  perTank: { value: 50, label: 'Puntos de tierra por tanque' },
  perAttackHeli: { value: 60, label: 'Puntos de tierra por helicóptero de ataque' },
  // Air
  perAircraft: { value: 1, label: 'Puntos de aire por avión de combate' },
  // Sea
  perCarrier: { value: 8, label: 'Puntos de mar por portaaviones' },
  perCruiser: { value: 4, label: 'Puntos de mar por crucero' },
  perDestroyer: { value: 3, label: 'Puntos de mar por destructor' },
  perFrigate: { value: 2, label: 'Puntos de mar por fragata' },
  perCorvette: { value: 1, label: 'Puntos de mar por corbeta' },
  perSubNuclear: { value: 4, label: 'Puntos de mar por submarino nuclear' },
  perSubConv: { value: 2, label: 'Puntos de mar por submarino convencional' },
  perAmphib: { value: 0.5, label: 'Puntos de mar por buque anfibio' },
  // Transport across the sea, in soldiers per week
  liftPerAmphib: { value: 1000, label: 'Soldados por semana que cruza cada buque anfibio' },
  liftPerBillion: { value: 100, label: 'Soldados por semana en transporte civil por cada 1000 millones de gasto' },
  // Geography
  seaKmPerWeek: { value: 4500, label: 'Kilómetros por semana de un convoy en el mar' },
  theaterKm: { value: 1000, label: 'Distancia a la que una base ya está dentro del teatro (km)' },
  airRangeKm: { value: 1500, label: 'Alcance de la aviación desde su base o su país (km)' },
  // Quality: (spending per soldier / world median) ^ exponent, within bounds
  qualityExponent: { value: 0.2, label: 'Exponente del factor de calidad (gasto por soldado)' },
  qualityMin: { value: 0.6, label: 'Factor de calidad mínimo' },
  qualityMax: { value: 1.6, label: 'Factor de calidad máximo' },
};
