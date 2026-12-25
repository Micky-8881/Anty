"""Warships each navy has in service, and the ones it commissioned in 2021-2025,
from Wikipedia fleet lists.

The yearly average of those five years is how fast its yards deliver. Only
combat types the model counts are read; auxiliaries, patrol and mine ships are
left out, and so are the ones built abroad. A navy whose list has no
commissioning dates gets no figure.
"""
import os
import re

from bs4 import BeautifulSoup

from wikitable import expand_table

YEARS = range(2021, 2026)
# The only navies with nuclear-powered submarines (as in build_data.py), and
# those among them whose submarines are all nuclear.
NUCLEAR = {"USA", "RUS", "CHN", "GBR", "FRA", "IND"}
ALL_NUCLEAR = {"USA", "GBR", "FRA"}
# The country as the lists with an "Origin" column write it.
HOME = {"IND": "India", "DEU": "Germany", "ESP": "Spain"}


def soup(raw, key):
    path = os.path.join(raw, f"w_{key}.html")
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as handle:
        page = BeautifulSoup(handle.read(), "lxml")
    for note in page.select("sup, style"):
        note.decompose()
    return page


def year_of(text):
    """The commissioning year written in a cell, or None."""
    match = re.search(r"\b(19[5-9]\d|20[0-3]\d)\b", text or "")
    return int(match.group(1)) if match else None


def kind_of(text, cid=None):
    """The model's ship type for a type or section name, or None."""
    t = text.lower()
    if any(word in t for word in ("auxiliar", "patrol", "mine", "tug", "survey", "training", "research",
                                  "replenishment", "tender", "lighter", "utility", "air-cushion", "lcac",
                                  "barge", "special-purpose", "hospital", "support", "sail", "historic",
                                  "fast attack", "rescue")):
        return None
    if "submarine" in t:
        if cid in NUCLEAR and ("ballistic" in t or "ssbn" in t):
            return "subsBallistic"
        if cid in ALL_NUCLEAR:
            return "subsNuclear"
        nuclear = any(word in t for word in ("nuclear", "cruise missile", "ssn", "ssgn"))
        if cid not in NUCLEAR or "conventional" in t or "diesel" in t:
            return "subsConv"
        return "subsNuclear" if nuclear else "subsConv"
    if "carrier" in t and "helicopter" not in t and "escort" not in t and "drone" not in t:
        return "carriers"
    if any(word in t for word in ("amphibious", "landing ship", "landing platform", "lhd", "lpd", "lsd",
                                  "dock landing", "helicopter carrier")):
        return "amphib"
    if "cruiser" in t or "battlecruiser" in t:
        return "cruisers"
    if "destroyer" in t or "ddg" in t:
        return "destroyers"
    if "frigate" in t or "ffm" in t:
        return "frigates"
    if "corvette" in t or "littoral combat" in t:
        return "corvettes"
    return None


def grid_of(table):
    return [[cell for cell in row] for row in expand_table(table)]


def header_row(grid, *words):
    """Index of the first row whose cells contain one of `words`, and that column."""
    for i, row in enumerate(grid[:4]):
        for j, cell in enumerate(row):
            if any(word in cell.lower() for word in words):
                return i, j
    return None, None


def title_of(table):
    """The section a table is in."""
    heading = table.find_previous(["h2", "h3", "h4"])
    return heading.get_text(" ", strip=True) if heading else ""


def count_table(page, cid, date_words=("commission", "comm."), type_words=("type",)):
    """Count ships per type in every wikitable of a page with one ship per row.

    The type comes from a Type column when there is one, else from the heading
    row above the ships (a row whose cells all repeat) or the section title.
    """
    found = {}
    names = set()
    for table in page.select("table.wikitable"):
        grid = grid_of(table)
        if not grid:
            continue
        head, date_col = header_row(grid, *date_words)
        if date_col is None or "estimated" in grid[head][date_col].lower():
            continue  # no dates, or only when ships being built may enter service
        _, type_col = header_row(grid[head:head + 1], *type_words)
        _, origin_col = header_row(grid[head:head + 1], "origin")
        section = ""
        title = title_of(table)
        for i, row in enumerate(grid):
            if len(set(row)) == 1:
                section = row[0]
                continue
            if i <= head or date_col >= len(row):
                continue
            year = year_of(row[date_col])
            if year not in YEARS:
                continue
            if origin_col is not None and HOME[cid] not in row[origin_col]:
                continue
            described = row[type_col] if type_col is not None and type_col < len(row) else ""
            kind = kind_of(described, cid) or kind_of(section, cid) or kind_of(title, cid)
            if not kind:
                continue
            key = (kind, tuple(row[:date_col]), year)
            if key in names:
                continue
            names.add(key)
            found[kind] = found.get(kind, 0) + 1
    return found


def per_year(counts):
    return {kind: round(n / len(YEARS), 2) for kind, n in sorted(counts.items())}


# China's list gives classes without dates, so each class article is read instead.
CHINA_CLASSES = {
    "fleet_type055": "destroyers", "fleet_type052d": "destroyers", "fleet_type054a": "frigates",
    "fleet_type054b": "frigates", "fleet_type056": "corvettes", "fleet_type075": "amphib",
    "fleet_type071": "amphib", "fleet_type039a": "subsConv", "fleet_type093": "subsNuclear",
    "fleet_fujian": "carriers",
}

# Navy list page -> country
LISTS = {
    "fleet_usa": "USA", "fleet_rus": "RUS", "fleet_jpn": "JPN", "fleet_ind": "IND", "fleet_kor": "KOR",
    "fleet_gbr": "GBR", "fleet_fra": "FRA", "fleet_ita": "ITA", "fleet_deu": "DEU", "fleet_esp": "ESP",
}


def class_ships(page):
    """Commissioning years of the ships in a class article, and how many more are
    active without one.

    Read from its first table with dates and those of the same section with the
    same columns up to the date: ships sold to other navies have their own.
    """
    years, undated = [], 0
    seen = set()
    own = None
    for table in page.select("table.wikitable"):
        grid = grid_of(table)
        if not grid:
            continue
        head, date_col = header_row(grid, "commission")
        if date_col is None:
            continue
        shape = (title_of(table), grid[head][:date_col])
        own = own or shape
        if shape != own:
            continue
        _, status_col = header_row(grid[head:head + 1], "status")
        for row in grid[head + 1:]:
            if len(set(row)) == 1 or date_col >= len(row):
                continue
            name = tuple(row[:2])
            if any(name) and name in seen:
                continue
            seen.add(name)
            year = year_of(row[date_col])
            if year:
                years.append(year)
            elif status_col is not None and row[status_col].lower().startswith("active"):
                undated += 1
    return years, undated


def infobox_year(page):
    """Year in the "Commissioned" row of a ship article's information box."""
    for row in page.select("table.infobox tr"):
        cells = [c.get_text(" ", strip=True) for c in row.find_all(["th", "td"])]
        if len(cells) > 1 and cells[0].lower().startswith("commissioned"):
            return year_of(cells[1])
    return None


def china(raw):
    """Its ships commissioned in the window, by type, and its active ones without a date."""
    counts, undated = {}, {}
    for key, kind in CHINA_CLASSES.items():
        page = soup(raw, key)
        if page is None:
            continue
        # The newest carrier has its own article: the date is in its box.
        years, missing = ([infobox_year(page)], 0) if kind == "carriers" else class_ships(page)
        n = sum(1 for year in years if year in YEARS)
        if n:
            counts[kind] = counts.get(kind, 0) + n
        if missing:
            undated[kind] = undated.get(kind, 0) + missing
    return counts, undated


def load_ships(raw):
    """{country: {type: commissionings per year}} for the navies with data, and
    {type: ships} for the Chinese ones that are active without a date."""
    out = {}
    for key, cid in LISTS.items():
        page = soup(raw, key)
        if page is None:
            continue
        counts = count_table(page, cid)
        if counts:
            out[cid] = per_year(counts)
    counts, undated = china(raw)
    if counts:
        out["CHN"] = per_year(counts)
    return out, undated


# ---------------------------------------------------------------- in service

# Where each list keeps the ships of each type: (section, group of rows in it).
# Chosen by hand, one navy at a time. A type with an empty list has no ships in
# it; one that is not here keeps the older figure. The escorts of Japan (DE) go
# with the frigates because of their size.
IN_SERVICE = {
    "CHN": ("fleet_chn", {
        "amphib": [("Amphibious assault ships", "Active"), ("Amphibious transport docks", "Active"),
                   ("Amphibious landing ships", "Active")],
        "cruisers": [], "destroyers": [("Destroyers", "Active")], "frigates": [("Frigates", "Active")],
        "corvettes": [("Corvettes", "Active")],
        "subsNuclear": [("Strategic", "Type 094"), ("Nuclear-powered attack", "Active")],
        "subsBallistic": [("Strategic", "Type 094")], "subsConv": [("Conventionally powered", "Active")]}),
    "RUS": ("fleet_rus", {
        "amphib": [("Landing ships", "Quantity")], "cruisers": [("Battlecruiser", "Quantity"), ("Cruisers", "Quantity")],
        "destroyers": [("Destroyers", "Quantity")], "frigates": [("Frigates", "Quantity")],
        "corvettes": [("Multipurpose corvettes", "Quantity"), ("Surface warfare corvettes", "Quantity"),
                      ("Anti-submarine corvettes", "Quantity"), ("Artillery corvettes", "Quantity")]}),
    "JPN": ("fleet_jpn", {
        "amphib": [("Landing ships", "Landing ships")], "cruisers": [],
        "destroyers": [("Destroyers", "Aegis"), ("Destroyers", "Destroyers - DD"), ("Helicopter destroyers", "DDH")],
        "frigates": [("Frigate Multi-Purpose", "Frigate"), ("Destroyer escorts", "Destroyer escorts")],
        "corvettes": [], "subsConv": [("Submarines", "Submarines")]}),
    "IND": ("fleet_ind", {
        "amphib": [("Amphibious", "Amphibious transport dock"), ("Amphibious", "Landing Ship Tank"),
                   ("Amphibious", "Landing Craft Utility")],
        "cruisers": [], "destroyers": [("Destroyers", "Destroyer")], "frigates": [("Frigates", "Frigate")],
        "corvettes": [("Corvettes", "Corvette")], "subsConv": [("Submarine fleet", "Attack submarine")]}),
    "KOR": ("fleet_kor", {
        "amphib": [("Amphibious assault ships", "Active"), ("Landing ship tank", "Active")], "cruisers": [],
        "destroyers": [("Destroyers", None)],  # its heading is older than its rows
        "frigates": [("Frigates", "Active")], "corvettes": [("Corvettes", "Active")],
        "subsConv": [("Attack submarines with ballistic", "Active"), ("Attack submarines", "Active")]}),
    "GBR": ("fleet_gbr", {
        "cruisers": [], "destroyers": [("Surface fleet", "Destroyers")], "frigates": [("Surface fleet", "Frigates")],
        "corvettes": []}),
    "FRA": ("fleet_fra", {
        "amphib": [("Helicopter carriers", "")], "cruisers": [], "destroyers": [],
        "frigates": [("Major surface combatants", "")], "corvettes": []}),
    "ITA": ("fleet_ita", {
        "amphib": [("Surface warship fleet", "Amphibious")], "cruisers": [],
        "destroyers": [("Surface warship fleet", "Destroyers")], "frigates": [("Surface warship fleet", "Frigates")],
        "corvettes": [], "subsConv": [("Submarine fleet", "Attack submarines")]}),
    "DEU": ("fleet_deu", {
        "amphib": [], "cruisers": [], "destroyers": [], "frigates": [("Surface fleet", "Frigates")],
        "corvettes": [("Surface fleet", "Corvettes")]}),
    "ESP": ("fleet_esp", {
        "amphib": [("Surface warship fleet", "Amphibious")], "cruisers": [], "destroyers": [],
        "frigates": [("Surface warship fleet", "Major surface combatants")], "corvettes": []}),
    "TUR": ("fleet_tur", {
        "amphib": [("Combatant ships", "Drone carrier"), ("Mine and Amphibious", "Landing ships tank")],
        "cruisers": [], "destroyers": [], "frigates": [("Combatant ships", "Frigates")],
        "corvettes": [("Combatant ships", "Corvettes")], "subsConv": [("Submarine fleet", "(13 active)")]}),
    "TWN": ("fleet_twn", {
        "amphib": [("Surface combat fleet", "Amphibious")], "cruisers": [],
        "destroyers": [("Surface combat fleet", "Destroyers")], "frigates": [("Surface combat fleet", "Frigates")],
        "corvettes": [("Surface combat fleet", "Corvettes")], "subsConv": [("Submarine fleet", "Current fleet")]}),
    "AUS": ("fleet_aus", {
        "amphib": [("Canberra", ""), ("Choules", "")], "cruisers": [], "destroyers": [("Hobart", "")],
        "frigates": [("Anzac", "")], "corvettes": []}),
    "IDN": ("fleet_idn", {
        "amphib": [("Amphibious Warfare fleet", "Landing Platform Dock"), ("Amphibious Warfare fleet", "Landing Ship")],
        "cruisers": [], "destroyers": [], "frigates": [("Surface fleet", "Frigate")],
        "corvettes": [("Surface fleet", "Corvette")], "subsConv": [("Submarine fleet", "Submarine (")]}),
    "PAK": ("fleet_pak", {
        "cruisers": [], "destroyers": [], "frigates": [("Frigates", "Active")], "corvettes": [("Corvettes", "Active")],
        "subsConv": [("Conventional Attack", "Active")]}),
    "NLD": ("fleet_nld", {
        "amphib": [("Navy combat fleet", "Amphibious")], "cruisers": [], "destroyers": [],
        "frigates": [("Navy combat fleet", "Frigates")], "corvettes": []}),
}
# The list of the United States is one table with the type of each ship.
UNITED_STATES = {
    "amphib": ("Amphibious transport dock", "Amphibious assault ship", "Dock landing ship"), "cruisers": ("Cruiser",),
    "destroyers": ("Destroyer",), "frigates": (), "corvettes": ("Littoral combat ship",),
    "subsNuclear": ("Attack submarine", "Ballistic missile submarine", "Guided missile submarine"),
    "subsBallistic": ("Ballistic missile submarine",), "subsCruise": ("Guided missile submarine",), "subsConv": (),
}


def stated(text):
    """The ships a heading says are in service: "Frigates (16 active) + (7 on order)" -> 16."""
    match = re.search(r"\((?:active\s+)?[≥>~]?\s*(\d+)", text or "", re.I)
    return int(match.group(1)) if match else None


def ships_of(page, section, group):
    """Ships in service of a group of rows ("": the whole section; None: its rows
    with a full date) of the first table under a section."""
    tables = [t for t in page.select("table.wikitable") if title_of(t).startswith(section)]
    table = next((t for t in tables if title_of(t) == section), tables[0])
    grid = grid_of(table)
    if group is None:
        _, date_col = header_row(grid, "commission")
        return sum(1 for row in grid if len(set(row)) > 1 and re.fullmatch(r"\d{4}-\d\d-(?!00)\d\d", row[date_col]))
    if group == "":
        return stated(title_of(table))
    row = next(r for r in grid if any(cell.startswith(group) for cell in r[:2]))
    if len(set(row)) > 1:  # a class with its number of ships
        _, number_col = header_row(grid, "number in service")
        return int(re.search(r"\d+", row[number_col]).group())
    return stated(row[0])


def in_service(raw):
    """{country: {type: ships}} of the navies with a current list."""
    out = {}
    for cid, (key, types) in IN_SERVICE.items():
        page = soup(raw, key)
        if page is not None:
            out[cid] = {kind: sum(ships_of(page, *where) for where in places) for kind, places in types.items()}
    page = soup(raw, "fleet_usa")
    if page is not None:
        grid = grid_of(page.select_one("table.wikitable"))
        _, type_col = header_row(grid, "type")
        listed = [row[type_col] for row in grid[1:]]
        out["USA"] = {kind: sum(listed.count(name) for name in names) for kind, names in UNITED_STATES.items()}
    # The landing ships of the United Kingdom sail with its auxiliary fleet.
    page = soup(raw, "fleet_rfa")
    if page is not None and "GBR" in out:
        out["GBR"]["amphib"] = sum(1 for t in page.select("table.wikitable") for row in grid_of(t)
                                   if row and row[0].startswith("Bay class"))
    return out
