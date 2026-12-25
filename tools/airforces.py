"""Read the aircraft of Wikipedia air force pages: how many fight, and of what type."""
import json
import os
import re

from bs4 import BeautifulSoup

from airtypes import COMBAT, SUPPORT, combat_type, support_type
from wikitable import expand_table, parse_number

COMBAT_ROLE = re.compile(r"fighter|multi-?role|strike|attack|bomber|interceptor|close air support"
                         r"|\bcas\b|air superiority|ground attack|air defen[cs]e", re.I)
COMBAT_SECTION = re.compile(r"combat|fighter|bomber|attack|strike|multirole", re.I)
NOT_COMBAT = re.compile(r"train|transport|tanker|refuel|awacs|aew|early warning|reconnaissance"
                        r"|surveillance|patrol|uav|ucav|unmanned|drone|liaison|vip|utility|rescue"
                        r"|research|test|demonstrat|missile|satellite|water bomber|fire ?fight", re.I)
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


def fleets(table, seen):
    """The fleets of one table: (what it is, name, role, section, quantity).

    What it is: "combat" aircraft, "attack" helicopter, "helicopter" or "other".
    `seen` collects the fleets already counted, so that one listed by two
    services of the same page is counted once.
    """
    before = set(seen)
    grid = expand_table(table, with_ids=True)
    if len(grid) < 2:
        return
    header = [text for text, _ in grid[0]]
    quantity = _column(header, "in service", "inventory", "quantity")
    if quantity is None:
        return
    role_column = _column(header, "role", "type", "class")
    notes_column = _column(header, "notes")
    kind_columns = [i for i, title in enumerate(header)
                    if any(word in title.lower() for word in ("propulsion", "class", "type", "role"))]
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
        fleet = (" ".join(texts[:1] + texts[3:4]), number)
        if fleet in before:
            continue
        # The model is named in the cells before the quantity; the notes only talk about it.
        model = " ".join(texts[i] for i in range(min(quantity, len(texts))) if i != role_column)
        kinds = [section] + [texts[i] for i in kind_columns if i < len(texts)]
        unmanned = (any(t.strip().lower() == "unmanned" for t in texts)
                    or re.search(r"uav|ucav|unmanned|drone", section, re.I))
        # "Conversion trainer" in a combat section is a two-seat combat aircraft.
        in_combat_section = bool(COMBAT_SECTION.search(section) and not NOT_COMBAT.search(section))
        excluded = NOT_COMBAT.search(role) and not (in_combat_section and "conversion" in role.lower())
        what = "other"
        if unmanned:
            pass
        elif any(HELICOPTER.search(value) for value in kinds):
            other_use = re.search(r"transport|utility|train", role, re.I) and "attack" not in role.lower()
            what = "attack" if ATTACK_MODEL.search(name) and not other_use else "helicopter"
        elif excluded or (NOT_COMBAT.search(section) and not COMBAT_SECTION.search(section)):
            pass
        elif in_combat_section or COMBAT_ROLE.search(role):
            what = "combat"
        if what in ("combat", "attack"):
            counted.add(cell_id)
            seen.add(fleet)
        elif what == "other":
            notes = texts[notes_column] if notes_column is not None and notes_column < len(texts) else ""
            if re.match(r"(?:on )?order", notes, re.I) or ("other", *fleet) in seen:
                continue
            seen.add(("other", *fleet))
        yield what, model, role, section, number


def inventory(html):
    """Every fleet in service of a page."""
    soup = BeautifulSoup(html, "lxml")
    seen = set()
    for table in soup.select("table.wikitable"):
        headings = [table.find_previous("h2"), table.find_previous(["h2", "h3", "h4", "h5"])]
        if any(h and SKIP_HEADING.search(h.get_text(" ", strip=True)) for h in headings):
            continue
        yield from fleets(table, seen)


def count_aircraft(html):
    """(combat aircraft, attack helicopters) over every table of a page."""
    totals = {"combat": 0, "attack": 0}
    for what, _, _, _, number in inventory(html):
        if what in totals:
            totals[what] += number
    return totals["combat"], totals["attack"]


def air_types(html):
    """How many aircraft of each type, and the models behind each figure.

    A combat aircraft whose model is not in the table is an error: every type of
    the pages in use is classified by hand.
    """
    models = {}
    for what, model, role, section, number in inventory(html):
        if not number:
            continue
        if what == "combat":
            found = combat_type(model)
            if not found:
                raise ValueError(f"unclassified combat aircraft: {model!r}")
        elif what == "other":
            found = support_type(model, role, section)
            if found and not found[0]:
                raise ValueError(f"unnamed support aircraft: {model!r}")
        else:
            found = None
        if found:
            models[found] = models.get(found, 0) + number
    order = {kind: i for i, kind in enumerate(COMBAT + SUPPORT)}
    listed = sorted(([name, kind, n] for (name, kind), n in models.items()), key=lambda m: (order[m[1]], -m[2], m[0]))
    kinds = {}
    for _, kind, n in listed:
        kinds[kind] = kinds.get(kind, 0) + n
    return {"kinds": kinds, "models": listed}


# Pages that leave out part of the fleet (France: naval aviation).
INCOMPLETE = {"FRA"}


# What the published counts of a type disagree on, with where each one comes from.
NOTES = {"CHN": {
    "kind": "stealth",
    "text": "No hay cifra oficial del J-20: las publicadas van de unos 300 (septiembre de 2025) a 500 (mitad de 2026).",
    "links": [["The Aviationist", "https://theaviationist.com/2025/09/17/china-300th-j-20/"],
              ["Wikipedia", "https://en.wikipedia.org/wiki/Chengdu_J-20"]],
}}


def article(html):
    """Address of the article a downloaded page came from."""
    return BeautifulSoup(html, "lxml").select_one("link[rel=canonical]")["href"]


def load_air(raw, countries, sources):
    """Set the totals of each country and return its aircraft by type."""
    types = {}
    for cid in AIR_PAGES:
        path = os.path.join(raw, f"w_air_{cid}.html")
        if not os.path.exists(path):
            continue
        with open(path, encoding="utf-8") as handle:
            html = handle.read()
        combat, helicopters = count_aircraft(html)
        if combat:
            types[cid] = {"src": f"air-{cid}", **air_types(html)}
            if cid in NOTES:
                types[cid]["note"] = NOTES[cid]
            sources[f"air-{cid}"] = {"name": f"Wikipedia: aviones en servicio, por modelo ({cid})", "year": 2026,
                                     "url": article(html)}
        # A page without a readable inventory keeps the older figure. Helicopters
        # come from the uniform table and the page only fills a missing figure.
        if combat >= 10 and cid not in INCOMPLETE:
            countries.set(cid, "aircraft", combat, "wiki-air")
        if helicopters >= 3 and countries.rows[cid]["attackHelis"] is None:
            countries.set(cid, "attackHelis", helicopters, "wiki-air")
    return types


def write_air(types, out):
    with open(out, "w", encoding="utf-8") as handle:
        handle.write("{\n" + ",\n".join(
            f"{json.dumps(cid)}:{json.dumps(air, ensure_ascii=False, separators=(',', ':'))}"
            for cid, air in types.items()) + "\n}\n")
