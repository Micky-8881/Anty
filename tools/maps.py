"""Air bases and the sea network for the map -> app/data/airbases.json, sea.json.

Usage: python3 tools/maps.py RAW_DIR   (files from fetch.py)

Air bases: Wikipedia lists for China, the United States, India, Pakistan,
Russia (with those it holds in occupied Crimea), North Korea and Taiwan; the
active bases of Japan, Germany and the United Kingdom; elsewhere the airports with a military name in `airportsdata` (MIT), completed
with civil airports up to five.
Sea routes: the network of `searoute` (Apache-2.0), made to draw shipping
routes, not to navigate. Arctic and river passages are left out.
"""
import ast
import csv
import json
import math
import os
import re
import sys

from bs4 import BeautifulSoup

from fleets import soup

OUT = os.path.join(os.path.dirname(__file__), "..", "app", "data")

BASE_PAGES = {
    # country: (raw page, tables to read)
    "CHN": ("base_chn", [0]),
    "IND": ("base_ind", [0]),
    "PAK": ("base_pak", [0, 1]),
    "USA": ("base_usa", [0, 2, 3, 4, 5]),
}
MILITARY = re.compile(r"\b(air base|air force base|afb|naval air|air station|army air ?field|military|"
                      r"air force station|raf |airbase)\b", re.I)
PASSAGES_CLOSED = {"northwest", "northeast", "don-volga"}
# Countries whose airfields in airportsdata mix in closed ones: their active air
# bases, by ICAO code (the coordinates come from airportsdata).
ACTIVE = {
    "GBR": {"EGVN": "RAF Brize Norton", "EGXC": "RAF Coningsby", "EGQS": "RAF Lossiemouth", "EGYM": "RAF Marham",
            "EGXW": "RAF Waddington", "EGVO": "RAF Odiham", "EGUB": "RAF Benson", "EGWU": "RAF Northolt",
            "EGDY": "RNAS Yeovilton"},
    "DEU": {"ETSB": "Büchel", "ETNN": "Nörvenich", "ETNW": "Wunstorf", "ETSN": "Neuburg", "ETNL": "Laage",
            "ETNS": "Schleswig", "ETSI": "Manching"},
    "JPN": {"RJCJ": "Chitose", "RJSM": "Misawa", "RJST": "Matsushima", "RJAH": "Hyakuri", "RJTJ": "Iruma",
            "RJNK": "Komatsu", "RJNG": "Gifu", "RJNH": "Hamamatsu", "RJNA": "Komaki", "RJFZ": "Tsuiki",
            "RJFA": "Ashiya", "RJFN": "Nyutabaru", "ROAH": "Naha"},
}
FEW_BASES = 5  # a country with fewer military airfields also gets civil airports
# Areas under the other side's control, whose airfields are not the country's to use:
# Crimea and the occupied south and east of Ukraine.
NOT_HELD = {"UKR": lambda lat, lng: (lat <= 46.25 and 32.4 <= lng <= 36.7) or (46.5 <= lat <= 49.4 and lng >= 36.5)}

# Main naval bases, by UN/LOCODE (the port next to the base where the base
# itself is not in the data).
NAVAL = {
    "USA": ["USORF", "USSAN", "USHNL"], "CHN": ["CNTAO", "CNNGB", "CNSYX"],
    "RUS": ["RUMMK", "RUVVO", "RUKGD", "RUNVS"], "JPN": ["JPYOS", "JPMAI", "JPSSB", "JPKRE"],
    "IND": ["INBOM", "INVTZ", "INKRW"], "GBR": ["GBPLY", "GBPME"], "FRA": ["FRBES", "FRTLN"],
    "ITA": ["ITTAR", "ITSPE"], "ESP": ["ESCAD", "ESFRO", "ESCAR"], "DEU": ["DEKEL", "DEWVN"],
    "KOR": ["KRPUS"], "PRK": ["KPNAM", "KPWON"], "TWN": ["TWKHH", "TWKEL"], "TUR": ["TRIZT", "TRIZM"],
    "IRN": ["IRBND", "IRBUS"], "PAK": ["PKKHI"], "ISR": ["ILHFA", "ILASH"], "GRC": ["GRPIR"],
}
PORTS_PER_COUNTRY = 10


def km(a, b):
    """Great-circle distance between (lat, lng) pairs."""
    lat1, lng1, lat2, lng2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


def geo_of(cell_or_row):
    span = cell_or_row.select_one("span.geo")
    if not span:
        return None
    lat, lng = (float(x) for x in span.get_text().split(";"))
    return lat, lng


def listed_bases(raw, key, tables):
    """(name, lat, lng) for each row of the chosen tables that has coordinates."""
    page = soup(raw, key)
    found = []
    chosen = page.select("table.wikitable")
    for index in tables:
        for row in chosen[index].find_all("tr")[1:]:
            cell = row.find(["td", "th"])
            place = geo_of(row)
            if cell and place:
                found.append((cell.get_text(" ", strip=True), *place))
    return found


def taiwan_bases(raw):
    page = soup(raw, "base_twn")
    found, military = [], False
    for row in page.select("table.wikitable")[0].find_all("tr"):
        cells = [c.get_text(" ", strip=True) for c in row.find_all(["td", "th"])]
        if cells and len(set(cells)) == 1:
            military = "military" in cells[0].lower() or "air force" in cells[0].lower()
            continue
        place = geo_of(row)
        if military and place and len(cells) > 3:
            found.append((cells[3] or cells[0], *place))
    return found


def names_in(raw, key, table):
    """First cell of each row of one table (rows without coordinates)."""
    rows = soup(raw, key).select("table.wikitable")[table].find_all("tr")[1:]
    out = []
    for row in rows:
        cell = row.find(["td", "th"])
        if cell:
            out.append(cell.get_text(" ", strip=True))
    return out


def airports(raw):
    with open(os.path.join(raw, "airportsdata", "airports.csv"), encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


def plain(name):
    name = name.encode("ascii", "ignore").decode().lower()
    name = re.sub(r"\b(air base|air force base|airport|air field|airfield|international|base|airbase|aerodrome)\b",
                  " ", name)
    return " ".join(re.sub(r"[^a-z0-9 ]", " ", name).split())


def looked_up(raw, names, listed, coords):
    """Coordinates for named bases: from their article, else from airportsdata."""
    by_name = {}
    for row in listed:
        by_name.setdefault(plain(row["name"]), row)
        by_name.setdefault(plain(row["city"]), row)
    found = []
    for name in names:
        if coords.get(name):
            found.append((name, *coords[name]))
        elif plain(name) in by_name:
            row = by_name[plain(name)]
            found.append((name, float(row["lat"]), float(row["lon"])))
    return found


def spread(points, most):
    """At most `most` of the points, chosen far from each other."""
    if len(points) <= most:
        return points
    chosen = [points[0]]
    while len(chosen) < most:
        chosen.append(max(points, key=lambda p: min(km(p[1:3], c[1:3]) for c in chosen)))
    return chosen


def air_bases(raw, ids):
    listed = airports(raw)
    with open(os.path.join(raw, "coords.json"), encoding="utf-8") as handle:
        coords = json.load(handle)
    bases = {cid: listed_bases(raw, key, tables) for cid, (key, tables) in BASE_PAGES.items()}
    bases["TWN"] = taiwan_bases(raw)
    russia = [row for row in listed if row["country"] == "RU"]
    bases["RUS"] = looked_up(raw, names_in(raw, "base_rus", 0), russia, coords)
    korea = [row for row in listed if row["country"] == "KP"]
    bases["PRK"] = looked_up(raw, names_in(raw, "base_prk", 1), korea, coords)
    by_code = {row["icao"]: row for row in listed}
    for cid, codes in ACTIVE.items():
        bases[cid] = [(name, float(by_code[code]["lat"]), float(by_code[code]["lon"])) for code, name in codes.items()]
    for cid, iso2 in ids.items():
        if len(bases.get(cid, [])) >= 3:
            continue
        lost = NOT_HELD.get(cid, lambda lat, lng: False)
        here = [row for row in listed if row["country"] == iso2 and not lost(float(row["lat"]), float(row["lon"]))]
        military = [(r["name"], float(r["lat"]), float(r["lon"])) for r in here if MILITARY.search(r["name"])]
        found = bases.get(cid, []) + military
        if len(found) < FEW_BASES:
            civil = [(r["name"], float(r["lat"]), float(r["lon"])) for r in here
                     if r["iata"] and (r["name"], float(r["lat"]), float(r["lon"])) not in found]
            found += spread(civil, FEW_BASES - len(found))
        bases[cid] = found
    out = {}
    for cid in sorted(bases):
        rows = [[name.replace("\ufeff", "").strip(), round(lat, 3), round(lng, 3)]
                for name, lat, lng in bases[cid] if -90 <= lat <= 90 and -180 <= lng <= 180]
        if rows:
            out[cid] = rows
    return out


def literal(path, name):
    """A module-level literal of a data file, read without running it."""
    with open(path, encoding="utf-8") as handle:
        tree = ast.parse(handle.read())
    for node in tree.body:
        if isinstance(node, (ast.Assign, ast.AnnAssign)):
            target = node.targets[0] if isinstance(node, ast.Assign) else node.target
            if getattr(target, "id", None) == name:
                return ast.literal_eval(node.value)
    raise KeyError(name)


def network(raw):
    """Nodes [(lng, lat)] and undirected edges {(a, b): km} of the largest connected part."""
    data = os.path.join(raw, "searoute", "data")
    edges = literal(os.path.join(data, "marnet_dict.py"), "edge_list")
    links = {}
    for a, others in edges.items():
        for b, edge in others.items():
            if edge.get("passage") in PASSAGES_CLOSED:
                continue
            links.setdefault(a, set()).add(b)
            links.setdefault(b, set()).add(a)
    seen, largest = set(), []
    for start in links:
        if start in seen:
            continue
        part, queue = [start], [start]
        seen.add(start)
        while queue:
            for other in links[queue.pop()]:
                if other not in seen:
                    seen.add(other)
                    part.append(other)
                    queue.append(other)
        largest = max(largest, part, key=len)
    index = {point: i for i, point in enumerate(sorted(largest))}
    nodes = sorted(largest)
    pairs = {}
    for a in largest:
        for b in links[a]:
            i, j = index[a], index[b]
            if i < j:
                pairs[(i, j)] = max(1, round(km((a[1], a[0]), (b[1], b[0]))))
    return nodes, pairs


def ports(raw, nodes, ids):
    """Per country: [name, lng, lat, nearest node, naval 0/1]."""
    listed = literal(os.path.join(raw, "searoute", "data", "ports_dict.py"), "node_list")
    by_country = {}
    for (lng, lat), port in listed.items():
        by_country.setdefault(port["port"][:2], []).append((port["name"], lat, lng, port["port"], port.get("t")))

    def nearest(lat, lng):
        return min(range(len(nodes)), key=lambda i: km((lat, lng), (nodes[i][1], nodes[i][0])))

    out = {}
    for cid, iso2 in ids.items():
        here = by_country.get(iso2, [])
        if not here:
            continue
        naval = []
        for code in NAVAL.get(cid, []):
            match = next((p for p in here if p[3] == code), None)
            if match:
                naval.append(match)
        main = [p for p in here if p[4] == 1.0 and p not in naval] or [p for p in here if p not in naval]
        chosen = naval + spread(main, max(1, PORTS_PER_COUNTRY - len(naval)))
        out[cid] = [[name, round(lng, 2), round(lat, 2), nearest(lat, lng), int((name, lat, lng, code, t) in naval)]
                    for name, lat, lng, code, t in chosen]
    return out


def country_ids():
    """{country: ISO2} for every country, and the same for those with a coast."""
    with open(os.path.join(OUT, "countries.json"), encoding="utf-8") as handle:
        listed = json.load(handle)
    return ({c["id"]: c["iso2"] for c in listed}, {c["id"]: c["iso2"] for c in listed if not c["landlocked"]})


def build(raw):
    ids, coastal = country_ids()
    nodes, pairs = network(raw)
    sea = {"nodes": [[round(lng, 2), round(lat, 2)] for lng, lat in nodes],
           "edges": [x for (a, b), d in sorted(pairs.items()) for x in (a, b, d)],
           "ports": ports(raw, nodes, coastal)}
    return air_bases(raw, ids), sea


def write(name, value):
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as handle:
        json.dump(value, handle, ensure_ascii=False, separators=(",", ":"))


def main(raw):
    bases, sea = build(raw)
    write("airbases.json", bases)
    write("sea.json", sea)
    path = os.path.join(OUT, "sources.json")
    with open(path, encoding="utf-8") as handle:
        sources = json.load(handle)
    sources.update({
        "airbases": {"name": "Wikipedia: listas de bases aéreas (China, EE. UU., India, Pakistán, Rusia —incluye las "
                             "de Crimea ocupada—, Corea del Norte y Taiwán) y airportsdata (en otros países puede "
                             "incluir aeródromos militares cerrados)", "year": 2026,
                     "url": "https://en.wikipedia.org/wiki/Lists_of_military_installations", "license": "CC BY-SA 4.0 / MIT"},
        "searoute": {"name": "searoute: red de rutas marítimas y puertos (para dibujar, no para navegar)",
                     "year": 2025, "url": "https://pypi.org/project/searoute/", "license": "Apache-2.0"},
    })
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(sources, handle, ensure_ascii=False, indent=1)
    print("air bases:", sum(len(v) for v in bases.values()), "in", len(bases), "countries")
    print("sea nodes:", len(sea["nodes"]), "edges:", len(sea["edges"]) // 3, "countries with ports:", len(sea["ports"]))


if __name__ == "__main__":
    main(sys.argv[1])
