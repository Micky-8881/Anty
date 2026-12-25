"""Count combat aircraft and attack helicopters on Wikipedia air force pages."""
import os
import re

from bs4 import BeautifulSoup

from wikitable import expand_table, parse_number

COMBAT_ROLE = re.compile(r"fighter|multi-?role|strike|attack|bomber|interceptor|close air support"
                         r"|\bcas\b|air superiority|ground attack|air defen[cs]e", re.I)
COMBAT_SECTION = re.compile(r"combat|fighter|bomber|attack|strike|multirole", re.I)
NOT_COMBAT = re.compile(r"train|transport|tanker|refuel|awacs|aew|early warning|reconnaissance"
                        r"|surveillance|patrol|uav|ucav|unmanned|drone|liaison|vip|utility|rescue"
                        r"|research|test|demonstrat|missile|satellite", re.I)
HELICOPTER = re.compile(r"helicopter|rotorcraft|rotary", re.I)
# Dedicated attack helicopters by name. Only checked on helicopter rows, because
# "Cobra", "Viper" and "Tiger" also name aeroplanes.
ATTACK_MODEL = re.compile(r"AH-64|AH-1[A-Z]?\b|AH-2\b|AH-6\b|Apache|SuperCobra|Cobra(?! Ball)|Viper"
                          r"|Ka-5[02]|Mi-2[458]|Mi-35|\bZ-10|\bZ-19|T-?129|T-?929|A-?129|Mangusta"
                          r"|AW-?249|\bTig(?:er|re)\b|Rooivalk|Prachand|\bLCH\b|Toufan")
# Headings of tables that do not list aircraft in service.
SKIP_HEADING = re.compile(r"develop|on order|retired|former|historic|planned|future|procure|memorial"
                          r"|demonstrat|display|contractor|ministry|previous|museum|\b1[89]\d\d\b|world war|cold war", re.I)
NUMBER = r"(?:\d{1,3}(?:,\d{3})+|\d+)"
AIR_PAGES = ["USA", "CHN", "RUS", "IND", "JPN", "KOR", "PRK", "GBR", "FRA", "DEU", "ITA", "TUR",
             "ISR", "IRN", "PAK", "SAU", "EGY", "BRA", "ARG", "CHL", "PER", "COL", "MEX", "VEN",
             "UKR", "POL", "TWN", "AUS", "CAN", "ESP", "IDN", "VNM"]


def _column(header, *names):
    for name in names:
        for index, title in enumerate(header):
            if name in title.lower():
                return index
    return None


def quantity_in(text):
    """Quantity of a cell. A cell that is only several numbers lists one per variant."""
    plain = re.sub(r"\[[^\]]*\]|\([^)]*\)", " ", text or "")
    plain = re.sub(rf"\+?\s*{NUMBER}\+?\s*(?:prototypes?,?|on order|ordered|planned)", " ", plain).strip()
    if re.fullmatch(rf"{NUMBER}\+?(?:\s+{NUMBER}\+?)+", plain):
        return sum(int(part.rstrip("+").replace(",", "")) for part in plain.split())
    return parse_number(plain)


def count_table(table, seen=None):
    """(combat aircraft, attack helicopters) listed in one table.

    `seen` collects (name, quantity) pairs so that a fleet listed by two
    services of the same page is counted once.
    """
    before = set(seen or ())
    grid = expand_table(table, with_ids=True)
    if len(grid) < 2:
        return 0, 0
    header = [text for text, _ in grid[0]]
    quantity = _column(header, "in service", "inventory", "quantity")
    if quantity is None:
        return 0, 0
    role_column = _column(header, "role", "type", "class")
    kind_columns = [i for i, title in enumerate(header)
                    if any(word in title.lower() for word in ("propulsion", "class", "type", "role"))]
    combat = helicopters = 0
    section = ""
    counted = set()
    for row in grid[1:]:
        texts = [text for text, _ in row]
        filled = [t for t in texts if t]
        if len(row) > 1 and filled and len(set(filled)) == 1 and len(filled) > len(row) // 2:
            section = filled[0]
            continue
        if quantity >= len(row):
            continue
        text, cell_id = row[quantity]
        number = quantity_in(text)
        if number is None or cell_id in counted:
            continue
        role = texts[role_column] if role_column is not None and role_column < len(texts) else ""
        name = " ".join(texts[:2] + texts[3:4])
        if any("total" in t.lower() for t in texts[:2]) or SKIP_HEADING.search(section):
            continue
        if (any(t.strip().lower() == "unmanned" for t in texts)
                or re.search(r"uav|ucav|unmanned|drone", section, re.I)):
            continue
        fleet = (" ".join(texts[:1] + texts[3:4]), number)
        if fleet in before:
            continue
        kinds = [section] + [texts[i] for i in kind_columns if i < len(texts)]
        if any(HELICOPTER.search(value) for value in kinds):
            other_use = re.search(r"transport|utility|train", role, re.I) and "attack" not in role.lower()
            if ATTACK_MODEL.search(name) and not other_use:
                helicopters += number
                counted.add(cell_id)
                if seen is not None:
                    seen.add(fleet)
            continue
        in_combat_section = bool(COMBAT_SECTION.search(section) and not NOT_COMBAT.search(section))
        # "Conversion trainer" in a combat section is a two-seat combat aircraft.
        excluded = NOT_COMBAT.search(role) and not (in_combat_section and "conversion" in role.lower())
        if excluded or (NOT_COMBAT.search(section) and not COMBAT_SECTION.search(section)):
            continue
        if in_combat_section or COMBAT_ROLE.search(role):
            combat += number
            counted.add(cell_id)
            if seen is not None:
                seen.add(fleet)
    return combat, helicopters


def count_aircraft(html):
    """Totals over every table of a page."""
    soup = BeautifulSoup(html, "lxml")
    combat = helicopters = 0
    seen = set()
    for table in soup.select("table.wikitable"):
        headings = [table.find_previous("h2"), table.find_previous(["h2", "h3", "h4", "h5"])]
        if any(h and SKIP_HEADING.search(h.get_text(" ", strip=True)) for h in headings):
            continue
        c, h = count_table(table, seen)
        combat += c
        helicopters += h
    return combat, helicopters


# Pages that leave out part of the fleet (France: naval aviation).
INCOMPLETE = {"FRA"}


def load_air(raw, countries):
    for cid in AIR_PAGES:
        path = os.path.join(raw, f"w_air_{cid}.html")
        if not os.path.exists(path):
            continue
        with open(path, encoding="utf-8") as handle:
            combat, helicopters = count_aircraft(handle.read())
        # A page without a readable inventory keeps the older figure. Helicopters
        # come from the uniform table and the page only fills a missing figure.
        if combat >= 10 and cid not in INCOMPLETE:
            countries.set(cid, "aircraft", combat, "wiki-air")
        if helicopters >= 3 and countries.rows[cid]["attackHelis"] is None:
            countries.set(cid, "attackHelis", helicopters, "wiki-air")
