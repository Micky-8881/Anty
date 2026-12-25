"""Build app/data/*.json from the raw sources downloaded by fetch.py.

Usage: python3 tools/build_data.py RAW_DIR
Every figure keeps the id of the source it came from. A figure that no source
gives stays null: nothing is estimated or filled in.
"""
import json
import os
import re
import shutil
import sys
import unicodedata

import openpyxl
from bs4 import BeautifulSoup

from wikitable import cell_text, expand_table, parse_number

OUT = os.path.join(os.path.dirname(__file__), "..", "app", "data")

SOURCES = {
    "sipri2025": {"name": "SIPRI Military Expenditure Database 2025", "year": 2025,
                  "url": "https://www.sipri.org/databases/milex", "license": "uso no comercial con cita"},
    "sipri2025e": {"name": "SIPRI 2025 (estimación de SIPRI)", "year": 2025,
                   "url": "https://www.sipri.org/databases/milex", "license": "uso no comercial con cita"},
    "nukes2026": {"name": "Wikipedia: estados con armas nucleares (cifras SIPRI/FAS)", "year": 2026,
                  "url": "https://en.wikipedia.org/wiki/List_of_states_with_nuclear_weapons"},
    "wiki-personnel": {"name": "Wikipedia: personal militar por país (IISS y otras)", "year": 2026,
                       "url": "https://en.wikipedia.org/wiki/List_of_countries_by_number_of_military_and_paramilitary_personnel"},
    "wiki-equip": {"name": "Wikipedia: equipo militar por país (base IISS 2020)", "year": 2020,
                   "url": "https://en.wikipedia.org/wiki/List_of_countries_by_level_of_military_equipment"},
    "wiki-mbt": {"name": "Wikipedia: tanques de batalla por país", "year": 2026,
                 "url": "https://en.wikipedia.org/wiki/List_of_main_battle_tanks_by_country"},
    "wiki-carriers": {"name": "Wikipedia: portaaviones", "year": 2026,
                      "url": "https://en.wikipedia.org/wiki/List_of_aircraft_carriers"},
    "wiki-subs": {"name": "Wikipedia: submarinos en servicio", "year": 2026,
                  "url": "https://en.wikipedia.org/wiki/List_of_submarine_classes_in_service"},
    "wiki-air": {"name": "Wikipedia: aeronaves militares en servicio del país", "year": 2026,
                 "url": "https://en.wikipedia.org/wiki/Lists_of_currently_active_military_equipment_by_country"},
    "wiki-pop": {"name": "Wikipedia: países por población", "year": 2026,
                 "url": "https://en.wikipedia.org/wiki/List_of_countries_and_dependencies_by_population"},
    "wiki-gdp": {"name": "Wikipedia: países por PIB nominal (FMI)", "year": 2026,
                 "url": "https://en.wikipedia.org/wiki/List_of_countries_by_GDP_(nominal)"},
    "us-deploy": {"name": "Departamento de Defensa de EE. UU. al 30-09-2026 (vía Wikipedia)", "year": 2026,
                  "url": "https://en.wikipedia.org/wiki/United_States_military_deployments"},
    "wb": {"name": "Banco Mundial (población y PIB)", "year": 2025,
           "url": "https://data.worldbank.org", "license": "CC BY 4.0"},
    "wb-ppp": {"name": "Banco Mundial (PIB a precios de mercado entre PIB a poder de compra)", "year": 2025,
               "url": "https://data.worldbank.org/indicator/NY.GDP.MKTP.PP.CD", "license": "CC BY 4.0"},
    "wc": {"name": "world-countries (nombres, fronteras, coordenadas)", "year": 2026,
           "url": "https://github.com/mledoze/countries", "license": "ODbL"},
    # What the map is drawn from (maps.py and ground.py).
    "airbases": {"name": "Wikipedia: listas de bases aéreas (China, EE. UU., India, Pakistán, Rusia —incluye las "
                         "de Crimea ocupada— y Corea del Norte); en unos 80 países, bases elegidas a mano con las "
                         "coordenadas de airportsdata y Wikipedia; en el resto, aeródromos militares de "
                         "airportsdata (alguno puede estar cerrado) y aeropuertos civiles", "year": 2026,
                 "url": "https://en.wikipedia.org/wiki/Lists_of_military_installations", "license": "CC BY-SA 4.0 / MIT"},
    "searoute": {"name": "searoute: red de rutas marítimas y puertos (para dibujar, no para navegar)",
                 "year": 2025, "url": "https://pypi.org/project/searoute/", "license": "Apache-2.0"},
    "blue-marble": {"name": "NASA Blue Marble: imagen del mundo con relieve y fondo del mar", "year": 2004,
                    "url": "https://visibleearth.nasa.gov/collection/1484/blue-marble", "license": "dominio público"},
}

REGIONS = {"Asia": "Asia", "Europe": "Europa", "Africa": "África", "Americas": "América",
           "Oceania": "Oceanía", "Antarctic": "Antártida"}
EXTRA_IDS = {"TWN", "PSE", "UNK", "VAT"}
# Names that the source gives in English, without accent or out of date; as the UN writes them.
SPANISH = {"IRN": "Irán", "GRD": "Granada", "SLE": "Sierra Leona", "SWZ": "Eswatini", "MLI": "Malí",
           "KGZ": "Kirguistán"}

ALIASES = {
    "russia": "RUS", "russian federation": "RUS", "china": "CHN", "united states of america": "USA",
    "korea north": "PRK", "north korea": "PRK", "korea south": "KOR", "south korea": "KOR",
    "congo democratic republic of": "COD", "congo dr": "COD", "dr congo": "COD",
    "democratic republic of the congo": "COD", "congo democratic republic": "COD",
    "congo republic of": "COG", "congo republic": "COG", "republic of the congo": "COG", "congo": "COG",
    "czech republic": "CZE", "czechia": "CZE", "ivory coast": "CIV", "cote divoire": "CIV",
    "turkiye": "TUR", "turkey": "TUR", "viet nam": "VNM", "gambia the": "GMB", "the gambia": "GMB",
    "kyrgyz republic": "KGZ", "cape verde": "CPV", "cabo verde": "CPV", "east timor": "TLS",
    "timor leste": "TLS", "eswatini": "SWZ", "swaziland": "SWZ", "burma": "MMR", "taiwan": "TWN",
    "palestine": "PSE", "kosovo": "UNK", "north macedonia": "MKD", "macedonia": "MKD",
    "bosnia herzegovina": "BIH", "bosnia and herzegovina": "BIH", "trinidad and tobago": "TTO",
    "trinidad tobago": "TTO", "syria": "SYR", "iran": "IRN", "laos": "LAO", "brunei": "BRN",
    "moldova": "MDA", "vatican city": "VAT", "micronesia": "FSM", "the bahamas": "BHS", "bahamas": "BHS",
}

NAVIES = {
    "algerian": "DZA", "royal australian": "AUS", "bangladesh": "BGD", "brazilian": "BRA",
    "royal canadian": "CAN", "chilean": "CHL", "liberation army navy": "CHN", "colombian": "COL",
    "cuban": "CUB", "ecuadorian": "ECU", "egyptian": "EGY", "french": "FRA", "german": "DEU",
    "hellenic": "GRC", "indian navy": "IND", "indonesian": "IDN", "islamic republic of iran": "IRN",
    "israeli": "ISR", "italian": "ITA", "japan maritime": "JPN", "royal malaysian": "MYS",
    "myanmar": "MMR", "royal netherlands": "NLD", "korean people": "PRK", "royal norwegian": "NOR",
    "pakistan": "PAK", "peruvian": "PER", "polish": "POL", "portuguese": "PRT", "russian": "RUS",
    "singapore": "SGP", "south african": "ZAF", "republic of korea": "KOR", "spanish": "ESP",
    "swedish": "SWE", "republic of china": "TWN", "turkish": "TUR", "united states": "USA",
    "royal navy": "GBR", "venezuela": "VEN", "vietnam": "VNM",
}

# The only navies with nuclear-powered submarines in service (2026). Other
# missile submarines, such as North Korea's, are diesel-electric.
NUCLEAR_POWERED = {"USA", "RUS", "CHN", "GBR", "FRA", "IND"}

# The current list of ships of each navy (fleets.py says where each type is in it).
NAVY_LISTS = {
    "CHN": "List_of_active_People%27s_Liberation_Army_Navy_ships",
    "USA": "List_of_current_ships_of_the_United_States_Navy", "RUS": "List_of_active_Russian_Navy_ships",
    "JPN": "List_of_active_Japan_Maritime_Self-Defense_Force_ships", "IND": "List_of_active_Indian_Navy_ships",
    "KOR": "List_of_active_Republic_of_Korea_Navy_ships", "GBR": "List_of_active_Royal_Navy_ships",
    "FRA": "List_of_active_French_Navy_ships", "ITA": "List_of_active_Italian_Navy_ships",
    "DEU": "List_of_active_German_Navy_ships", "ESP": "List_of_active_Spanish_Navy_ships",
    "TUR": "List_of_active_Turkish_Navy_ships", "TWN": "List_of_active_Republic_of_China_Navy_ships",
    "AUS": "List_of_current_ships_of_the_Royal_Australian_Navy", "IDN": "List_of_active_Indonesian_Navy_ships",
    "PAK": "List_of_active_Pakistan_Navy_ships", "NLD": "List_of_active_Royal_Netherlands_Navy_ships",
}

FIELDS = ["pop", "gdp", "prices", "milex", "active", "reserve", "paramilitary", "tanks", "aircraft",
          "attackHelis", "carriers", "amphib", "cruisers", "destroyers", "frigates", "corvettes",
          "subsNuclear", "subsBallistic", "subsCruise", "subsConv", "nukes"]


def norm(name):
    name = re.sub(r"\[[^\]]*\]|\([^)]*\)", " ", name)
    name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    name = name.lower().replace("&", "and").replace("-", " ").replace("'", "")
    return " ".join(re.sub(r"[^a-z ]", " ", name).split())


class Countries:
    """Country records plus a way to find one by any of its names."""

    def __init__(self, raw):
        with open(os.path.join(raw, "npm", "world-countries", "package", "countries.json"),
                  encoding="utf-8") as handle:
            listed = json.load(handle)
        listed = [c for c in listed if c.get("unMember") or c["cca3"] in EXTRA_IDS]
        self.rows = {}
        self.names = {}
        for c in listed:
            record = {
                "id": c["cca3"], "iso2": c["cca2"], "ccn3": c.get("ccn3") or "",
                "name": SPANISH.get(c["cca3"], c["translations"]["spa"]["common"]), "flag": c.get("flag", ""),
                "region": REGIONS.get(c["region"], c["region"]),
                "lat": c["latlng"][0], "lng": c["latlng"][1], "areaKm2": c["area"],
                "landlocked": c["landlocked"], "borders": c.get("borders", []), "src": {},
            }
            for field in FIELDS:
                record[field] = None
            self.rows[record["id"]] = record
            for name in [c["name"]["common"], c["name"]["official"]]:
                self.names.setdefault(norm(name), record["id"])
        for c in listed:
            for name in c.get("altSpellings", []):
                if len(name) > 3:
                    self.names.setdefault(norm(name), c["cca3"])
        self.names.update(ALIASES)
        ids = set(self.rows)
        for record in self.rows.values():
            record["borders"] = [b for b in record["borders"] if b in ids]
        self.unknown = set()

    def find(self, name):
        key = norm(name)
        if not key or key in ("total", "world"):
            return None
        found = self.names.get(key)
        if found is None:
            self.unknown.add(name)
        return found if found in self.rows else None

    def set(self, cid, field, value, source):
        if value is None:
            return
        self.rows[cid][field] = value
        self.rows[cid]["src"][field] = source


def page(raw, key):
    path = os.path.join(raw, f"w_{key}.html")
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as handle:
        return BeautifulSoup(handle.read(), "lxml")


def column(header, *words):
    for index, title in enumerate(header):
        if all(word in title.lower() for word in words):
            return index
    raise KeyError(f"column {words} not found in {header}")


def load_world_bank(raw, countries):
    latest = {}
    for field in ("pop", "gdp", "gdpppp"):
        with open(os.path.join(raw, f"wb_{field}.json"), encoding="utf-8") as handle:
            _, rows = json.load(handle)
        for row in rows:
            cid = {"XKX": "UNK"}.get(row["countryiso3code"], row["countryiso3code"])
            if cid in countries.rows and row["value"] is not None:
                latest.setdefault(field, {})[cid] = (row["date"], row["value"])
                if field != "gdpppp":
                    countries.set(cid, field, round(row["value"]), "wb")
    # How dear things are next to the United States: 0.5 means that a dollar buys twice as much.
    for cid, (year, bought) in latest["gdpppp"].items():
        date, paid = latest["gdp"].get(cid, (None, None))
        if date == year:
            countries.set(cid, "prices", round(paid / bought, 3), "wb-ppp")


def load_missing_economy(raw, countries):
    """Population and GDP for places the World Bank does not list (Taiwan)."""
    for field, key, source in (("pop", "population", "wiki-pop"), ("gdp", "gdp", "wiki-gdp")):
        soup = page(raw, key)
        if soup is None:
            continue
        for table in soup.select("table.wikitable"):
            for row in expand_table(table):
                cid = countries.find(row[0]) if row and norm(row[0]) in countries.names else None
                if cid and countries.rows[cid][field] is None and len(row) > 1:
                    value = next((n for n in map(parse_number, row[1:]) if n), None)
                    if value and field == "gdp":
                        value *= 1_000_000  # the table is in millions of US dollars
                    countries.set(cid, field, value, source)


def load_sipri(raw, countries):
    book = openpyxl.load_workbook(os.path.join(raw, "sipri_milex.xlsx"), data_only=True)
    sheet = book["Current US$"]
    header_row = next(r for r in sheet.iter_rows() if r[0].value == "Country")
    year_column = next(i for i, c in enumerate(header_row) if c.value == 2025)
    for row in sheet.iter_rows(min_row=header_row[0].row + 1):
        name, cell = row[0].value, row[year_column]
        if not name or not isinstance(cell.value, (int, float)):
            continue
        cid = countries.find(str(name))
        if cid:
            colour = str(getattr(cell.font.color, "rgb", "") or "")
            estimated = colour.endswith(("0000FF", "FF0000"))
            countries.set(cid, "milex", round(cell.value), "sipri2025e" if estimated else "sipri2025")


def load_personnel(raw, countries):
    grid = expand_table(page(raw, "personnel").select("table.wikitable")[0])
    header = grid[0]
    columns = {"active": column(header, "active military"), "reserve": column(header, "reserve"),
               "paramilitary": column(header, "paramilitary")}
    for row in grid[1:]:
        cid = countries.find(row[0]) if row else None
        if cid:
            for field, index in columns.items():
                countries.set(cid, field, parse_number(row[index]), "wiki-personnel")


def load_equipment(raw, countries):
    grid = expand_table(page(raw, "equipment").select("table.wikitable")[0])
    header = grid[0]
    columns = {
        "tanks": column(header, "battle tanks"), "carriers": column(header, "aircraft carriers"),
        "amphib": column(header, "amphibious"), "cruisers": column(header, "cruisers"),
        "destroyers": column(header, "destroyers"), "frigates": column(header, "frigates"),
        "corvettes": column(header, "corvettes"), "subsNuclear": column(header, "nuclear submarines"),
        "subsConv": column(header, "non-nuclear"), "aircraft": column(header, "combat aircraft"),
        "attackHelis": column(header, "attack helicopters"),
    }
    listed = set()
    for row in grid[1:]:
        cid = countries.find(row[0]) if row else None
        if cid:
            listed.add(cid)
            for field, index in columns.items():
                countries.set(cid, field, parse_number(row[index]), "wiki-equip")
    return listed


# The current tank list mixes stored and retired vehicles for many countries, so
# the uniform table is used, except where the current rows were checked by hand
# and describe the fleet in service.
CURRENT_TANKS = {"USA", "CHN", "RUS", "POL", "GBR"}


def load_tanks(raw, countries):
    totals = {}
    for table in page(raw, "mbt").select("table.wikitable"):
        for row in expand_table(table)[1:]:
            if len(row) < 3:
                continue
            notes = " ".join(row[4:5]).lower()
            if notes.startswith(("retired", "scrapped", "currently not in service")):
                continue
            cid = countries.find(row[0])
            quantity = parse_number(row[2])
            if cid and quantity is not None:
                totals[cid] = totals.get(cid, 0) + quantity
    for cid, total in totals.items():
        if cid in CURRENT_TANKS or countries.rows[cid]["tanks"] is None:
            countries.set(cid, "tanks", total, "wiki-mbt")


def load_carriers(raw, countries):
    grid = expand_table(page(raw, "carriers").select("table.wikitable")[0])
    index = column(grid[0], "in service")
    listed = set()
    for row in grid[1:]:
        cid = countries.find(row[0]) if row else None
        if cid:
            listed.add(cid)
            countries.set(cid, "carriers", parse_number(row[index]), "wiki-carriers")
    # The page lists every navy with a carrier; helicopter ships are not counted.
    for cid, record in countries.rows.items():
        if cid not in listed and record["carriers"] is not None:
            countries.set(cid, "carriers", 0, "wiki-carriers")


def load_submarines(raw, countries, navy_countries):
    tables = page(raw, "subs").select("table.wikitable")
    grid = next(g for g in (expand_table(t) for t in tables) if g and g[0][0] == "Navy")
    operators = set()
    for row in grid[1:]:
        key = row[0].lower()
        cid = next((code for word, code in NAVIES.items() if word in key), None)
        if cid not in countries.rows:
            countries.unknown.add(row[0])
            continue
        operators.add(cid)
        ballistic, cruise, attack, diesel = (parse_number(v) or 0 for v in row[1:5])
        if cid not in NUCLEAR_POWERED:
            ballistic, cruise, attack, diesel = 0, 0, 0, ballistic + cruise + attack + diesel
        for field, value in (("subsNuclear", ballistic + cruise + attack), ("subsBallistic", ballistic),
                             ("subsCruise", cruise), ("subsConv", diesel)):
            countries.set(cid, field, value, "wiki-subs")
    for cid in navy_countries - operators:
        for field in ("subsNuclear", "subsBallistic", "subsCruise", "subsConv"):
            countries.set(cid, field, 0, "wiki-subs")


def load_navies(raw, countries):
    """The navies with a current list of ships replace the older figures."""
    from fleets import in_service

    for cid, types in in_service(raw).items():
        for kind, number in types.items():
            countries.set(cid, kind, number, f"navy-{cid}")
            SOURCES[f"navy-{cid}"] = {"name": f"Wikipedia: buques en servicio, según la lista de cada marina ({cid})",
                                      "year": 2026, "url": "https://en.wikipedia.org/wiki/" + NAVY_LISTS[cid]}


def load_nukes(raw, countries):
    grid = expand_table(page(raw, "nukes").select("table.wikitable")[0])
    armed = set()
    for row in grid:
        cid = countries.find(row[0]) if row and norm(row[0]) in countries.names else None
        if cid and parse_number(row[1]):
            armed.add(cid)
            countries.set(cid, "nukes", parse_number(row[1]), "nukes2026")
    for cid in set(countries.rows) - armed:
        countries.set(cid, "nukes", 0, "nukes2026")


def write_json(name, rows):
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as handle:
        handle.write("[\n" + ",\n".join(
            json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]\n")


def main(raw):
    from airforces import load_air, write_air
    from bases import load_bases
    from outlines import outlines

    os.makedirs(OUT, exist_ok=True)
    countries = Countries(raw)
    load_world_bank(raw, countries)
    load_missing_economy(raw, countries)
    load_sipri(raw, countries)
    load_personnel(raw, countries)
    listed = load_equipment(raw, countries)
    old = {cid: dict(record) for cid, record in countries.rows.items()}
    load_tanks(raw, countries)
    load_carriers(raw, countries)
    load_submarines(raw, countries, listed)
    load_navies(raw, countries)
    write_air(load_air(raw, countries, SOURCES), os.path.join(OUT, "air.json"))
    load_nukes(raw, countries)

    for record in countries.rows.values():
        record["src"]["geo"] = "wc"
    write_json("countries.json", sorted(countries.rows.values(), key=lambda r: r["name"]))
    with open(os.path.join(OUT, "sources.json"), "w", encoding="utf-8") as handle:
        json.dump(SOURCES, handle, ensure_ascii=False, indent=1)
    bases = load_bases(raw, countries)
    with open(os.path.join(OUT, "bases.json"), "w", encoding="utf-8") as handle:
        json.dump(bases, handle, ensure_ascii=False, indent=1)
    shutil.copy(os.path.join(raw, "npm", "world-atlas", "package", "countries-50m.json"),
                os.path.join(OUT, "world.json"))
    import production
    production.main(raw)  # industry.json, and its sources added to sources.json
    import posts
    posts.main(raw)  # posts.json, and its sources
    import technology
    technology.main(raw)  # tech.json, and its sources

    numbers = {r["ccn3"]: cid for cid, r in countries.rows.items() if r["ccn3"]}
    with open(os.path.join(OUT, "points.json"), "w", encoding="utf-8") as handle:
        json.dump(outlines(os.path.join(OUT, "world.json"), numbers), handle, separators=(",", ":"))

    print("countries:", len(countries.rows))
    for field in FIELDS:
        print(f"  {field:12s}", sum(1 for r in countries.rows.values() if r[field] is not None))
    print("unresolved names:", sorted(countries.unknown))
    print("differences > 25% between the current list and the 2020 table (check by hand):")
    for cid, record in countries.rows.items():
        for field in ("tanks", "aircraft", "attackHelis", "carriers", "subsNuclear", "subsConv"):
            before, after = old[cid][field], record[field]
            if before and after is not None and before > 20 and abs(after - before) / before > 0.25:
                print(f"   {cid} {field}: 2020={before} now={after} ({record['src'][field]})")


if __name__ == "__main__":
    main(sys.argv[1])
