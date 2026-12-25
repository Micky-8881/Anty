"""What each aircraft is: a short name for its model and the silhouette it gets.

The classification is this project's own, written by hand from the shape and the
main job of each model; the quantities come from the pages. Fighters: "heavy"
(twin-engined, over 12 t empty), "light", "delta" wing and "stealth". Then
"bomber", "wing" (flying-wing bomber) and "attack" (built to hit the ground).
"""
import re

COMBAT = ("stealth", "heavy", "light", "delta", "attack", "bomber", "wing")
SUPPORT = ("radar", "tanker", "drone")

# (kind, short name, pattern), in order: the first that matches decides.
MODELS = [(kind, name, re.compile(pattern, re.I)) for kind, name, pattern in (
    ("stealth", "F-22", r"\bF-22"), ("stealth", "F-35", r"\bF-35"), ("stealth", "J-20", r"\bJ-20"),
    ("stealth", "J-35", r"\bJ-35"), ("stealth", "Su-57", r"\bSu-57"),
    ("wing", "B-21", r"\bB-21\b"), ("wing", "B-2", r"\bB-2\b"),
    ("bomber", "B-52", r"\bB-52"), ("bomber", "B-1", r"\bB-1\b"), ("bomber", "H-6", r"\bH-6"),
    ("bomber", "Tu-22M", r"\bTu-22"), ("bomber", "Tu-95", r"\bTu-95"), ("bomber", "Tu-160", r"\bTu-160"),
    ("bomber", "Il-28", r"\bIl-28"),
    ("attack", "A-10", r"\bA-10"), ("attack", "OA-1K", r"\bOA-1K"), ("attack", "AC-130J", r"\bAC-130"),
    ("attack", "Super Tucano", r"Super Tucano|\bEMB 314"), ("attack", "Su-24", r"\bSu-24"),
    ("attack", "Su-25", r"\bSu-25"), ("attack", "JH-7", r"\bJH-7"), ("attack", "Jaguar", r"Jaguar"),
    ("attack", "Tornado", r"Tornado"), ("attack", "AMX", r"\bAMX\b"), ("attack", "A-4", r"\bA-4\b"),
    ("attack", "Harrier II", r"Harrier|\bAV-8"), ("attack", "AC-47T", r"\bBT-67|\bAC-47"),
    ("heavy", "F-15", r"\bF-15"), ("heavy", "F/A-18E/F", r"\bF/A-18[EF]|Super Hornet"),
    ("heavy", "Su-27", r"\bSu-27"), ("heavy", "Su-30", r"\bSu-30"), ("heavy", "Su-33", r"\bSu-33"),
    ("heavy", "Su-34", r"\bSu-34"), ("heavy", "Su-35", r"\bSu-35"), ("heavy", "J-11", r"\bJ-11"),
    ("heavy", "J-15", r"\bJ-15"), ("heavy", "J-16", r"\bJ-16"), ("heavy", "MiG-31", r"\bMiG-31"),
    ("heavy", "F-4", r"\bF-4\b"),
    ("delta", "Rafale", r"Rafale"), ("delta", "Eurofighter", r"Eurofighter|Typhoon"),
    ("delta", "Mirage 2000", r"Mirage 2000"), ("delta", "Gripen", r"Gripen"), ("delta", "J-10", r"\bJ-10"),
    ("delta", "J-7", r"\bJ-7\b"), ("delta", "J-8", r"\bJ-8\b"), ("delta", "Tejas", r"Tejas"),
    ("delta", "Kfir", r"Kfir"), ("delta", "MiG-21", r"\bMiG-21"),
    ("light", "J-5", r"Shenyang F-5"),  # North Korea's "F-5" is the export name of the Chinese J-5
    ("light", "J-6", r"\bJ-6\b"), ("light", "F-16", r"\bF-16"), ("light", "F/A-18", r"\bF/A-18|\bCF-18"),
    ("light", "MiG-29", r"\bMiG-29"), ("light", "MiG-35", r"\bMiG-35"), ("light", "MiG-23", r"\bMiG-23"),
    ("light", "F-2", r"\bF-2\b"), ("light", "F-5", r"\bF-5\b"), ("light", "KF-21", r"\bKF-21"),
    ("light", "FA-50", r"\bT-50|\bFA-50"),
)]

RADAR = re.compile(r"\bAEW|\bAW&C|AWACS|early warning|\bE-2C", re.I)
REFUEL = re.compile(r"refuel|tanker", re.I)
TANKER = re.compile(r"\bKC-|\bKE-3|\bYY-20|\bH-6U|MRTT|MMTT|Voyager|\bIl-78|\bCC-150|\bCC-330|Boeing 707", re.I)
# Drones that carry weapons. Small ones and those that only watch are left out.
ARMED_DRONE = [(name, re.compile(pattern, re.I)) for name, pattern in (
    ("MQ-9", r"\bMQ-9|Reaper|Predator B"), ("MQ-1C", r"\bMQ-1C"), ("MQ-28", r"\bMQ-28"), ("Protector", r"Protector"),
    ("GJ-1", r"\bGJ-1\b"), ("GJ-11", r"\bGJ-11"), ("CH-4", r"\bCH-4"), ("WJ-700", r"\bWJ-700"),
    ("Heron TP", r"Eitan|Heron TP"), ("Bayraktar TB2", r"\bTB2"), ("Akinci", r"Akinci"), ("Anka", r"\bAnka"),
    ("Aksungur", r"Aksungur"), ("Kizilelma", r"K[ıi]z[ıi]lelma"), ("Mohajer", r"Mohajer"),
    ("Saetbyol-9", r"Saetbyol-9"),
)]
# What support aircraft are called, by the names the pages use.
SUPPORT_NAMES = [(name, re.compile(pattern, re.I)) for name, pattern in (
    ("E-3", r"\bE-3"), ("E-2", r"\bE-2"), ("E-7", r"\bE-7\b|\bE-737"), ("E-767", r"\bE-767"),
    ("KJ-200", r"\bKJ-200\b"), ("KJ-2000", r"\bKJ-2000"), ("KJ-500", r"\bKJ-500"), ("KJ-600", r"\bKJ-600"), ("Y-8J", r"\bY-8J"),
    ("A-50", r"\bA-50"), ("Il-76TD", r"\bIl-76TD"), ("EMB-145", r"\bEMB-145"), ("E-99", r"\bE-99"),
    ("G550 CAEW", r"\bCAEW"), ("Boeing 707 Phalcon", r"Phalcon"), ("Saab 340", r"Saab 340"),
    ("Saab 2000", r"Saab 2000"), ("GlobalEye", r"GlobalEye"),
    ("KC-46", r"\bKC-46"), ("KC-135", r"\bKC-135"), ("KC-130", r"\bKC-130"), ("KC-767", r"\bKC-767"),
    ("KC-10", r"\bKC-10\b|\bKC-10A"), ("KC-707", r"\bKC-707|\bKE-3|Boeing 707"), ("KC-390", r"\bKC-390"),
    ("A400M MRTT", r"A400M MRTT"), ("A330 MRTT", r"MRTT|Voyager|\bKC-330|\bKC-30|\bCC-330"), ("CC-150", r"\bCC-150"),
    ("Il-78", r"\bIl-78"), ("YY-20", r"\bYY-20"), ("H-6U", r"\bH-6U"),
)]


def combat_type(name):
    """(short name, kind) of a combat aircraft, or None when the model is not in the table."""
    for kind, short, pattern in MODELS:
        if pattern.search(name):
            return short, kind
    return None


def _short(name, table):
    return next((short for short, pattern in table if pattern.search(name)), None)


def support_type(name, role, section):
    """(short name, kind) of a radar aircraft, a tanker or an armed drone; None for the rest."""
    drone = _short(name, ARMED_DRONE)
    if drone:
        return drone, "drone"
    if re.search(r"\buavs?\b|unmanned|drone", f"{section} {role}", re.I):
        return None
    # Command posts share the section of the radar aircraft in some pages.
    if RADAR.search(role) or RADAR.search(name) or (RADAR.search(section) and "command" not in role.lower()):
        return _short(name, SUPPORT_NAMES), "radar"
    if (REFUEL.search(role) or REFUEL.search(section)) and TANKER.search(name):
        return _short(name, SUPPORT_NAMES), "tanker"
    return None
