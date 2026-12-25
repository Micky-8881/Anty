"""Air bases and the sea network for the map -> app/data/airbases.json, sea.json.

Usage: python3 tools/maps.py RAW_DIR   (files from fetch.py)

Air bases: Wikipedia lists for China, the United States, India, Pakistan,
Russia (with those it holds in occupied Crimea) and North Korea; the ones chosen
by hand in air_bases.py for most other countries; elsewhere the airports with a
military name in `airportsdata` (MIT). Up to five, completed with civil airports.
Sea routes: the network of `searoute` (Apache-2.0), made to draw shipping
routes, not to navigate. Arctic and river passages are left out, and so are the
ports that are not by the sea of their own country.
"""
import ast
import csv
import json
import math
import os
import re
import sys

from bs4 import BeautifulSoup

from air_bases import ACTIVE, PLACES, SHORT, WITHOUT_AIRCRAFT
from fleets import soup
from outlines import coasts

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
FEW_BASES = 5  # a country with fewer military airfields also gets civil airports
LONGEST = 24  # letters in the name of one of these
# Areas the country does not control, whose airfields are not its own to use: Crimea and
# the occupied south and east of Ukraine; Abkhazia and South Ossetia; Somaliland; the north
# of Cyprus and the British base there.
NOT_HELD = {
    "UKR": lambda lat, lng: (lat <= 46.25 and 32.4 <= lng <= 36.7) or (46.5 <= lat <= 49.4 and lng >= 36.5),
    "GEO": lambda lat, lng: (lat >= 42.5 and lng <= 42.0) or (lat >= 42.1 and 43.4 <= lng <= 44.5),
    "SOM": lambda lat, lng: lat >= 8 and lng <= 48.5,
    "CYP": lambda lat, lng: lat >= 35.08 or (lat <= 34.62 and 32.9 <= lng <= 33.1),
}

# Main naval bases, by UN/LOCODE (the port next to the base where the base
# itself is not in the data) or, where that is missing too, by the coordinates of
# their Wikipedia article.
NAVAL = {
    "USA": ["USORF", "USSAN", "USHNL"], "CHN": ["CNTAO", "CNNGB", "CNSYX"],
    "RUS": ["RUMMK", "RUVVO", "RUKGD", "RUNVS"], "JPN": ["JPYOS", "JPMAI"],
    "IND": ["INBOM", "INVTZ", "INKRW"], "GBR": ["GBPLY"], "FRA": ["FRBES"],
    "ITA": ["ITTAR", "ITSPE"], "ESP": ["ESCAD", "ESFRO", "ESCAR"], "DEU": ["DEKEL", "DEWVN"],
    "KOR": ["KRPUS"], "PRK": ["KPNAM", "KPWON"], "TWN": ["TWKHH", "TWKEL"], "TUR": ["TRIZT", "TRIZM"],
    "IRN": ["IRBND", "IRBUS"], "PAK": ["PKKHI"], "ISR": ["ILHFA", "ILASH"], "GRC": ["GRPIR"],
}
NAVAL_PLACES = {"JPN": [("Sasebo", 33.1628, 129.7114)], "GBR": [("Portsmouth", 50.8042, -1.1025)],
                "FRA": [("Toulon", 43.1194, 5.9164)]}
PORTS_PER_COUNTRY = 10
FROM_THE_COAST = 80  # km up a river at which a port still counts (Antwerp is at 74)
FROM_THE_LANES = 400  # km: a port farther than this from the network is on another sea (the Caspian)


def km(a, b):
    """Great-circle distance between (lat, lng) pairs."""
    lat1, lng1, lat2, lng2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


def km_to_line(place, line):
    """From a (lat, lng) place to a line of them, on a plane laid flat about the place."""
    narrow = math.cos(math.radians(place[0]))
    flat = [(((lng - place[1] + 180) % 360 - 180) * narrow, lat - place[0]) for lat, lng in line]
    best = math.inf
    for (x0, y0), (x1, y1) in zip(flat, flat[1:]):
        dx, dy = x1 - x0, y1 - y0
        along = max(0, min(1, -(x0 * dx + y0 * dy) / ((dx * dx + dy * dy) or 1)))
        best = min(best, math.hypot(x0 + along * dx, y0 + along * dy))
    return math.radians(best) * 6371


def by_the_sea(here, coast, nodes):
    """The ports (name, lat, lng, ...) close to the coast of their country and to the network.

    The data has some far inland (Riyadh), on another sea (Bandar Anzali) or in the
    wrong place (Haikou, in Wuhan). A country without any other keeps the one closest
    to its coast, and one the map does not draw (coast None) all of them.
    """
    if not coast:
        return here
    away = {port: min(km_to_line(port[1:3], line) for line in coast) for port in here}
    fine = [port for port in here if away[port] <= FROM_THE_COAST
            and any(km(port[1:3], (lat, lng)) <= FROM_THE_LANES for lng, lat in nodes)]
    return fine or sorted(here, key=away.get)[:1]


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


def short(name):
    """The name of an air base without what all of them say."""
    name = re.sub(r"\s*[\[(][^\])]*[\])]", "", name.replace("\ufeff", "")).strip()
    if name in SHORT:
        return SHORT[name]
    name = name.split("/")[0]
    generic = (r"Air National Guard Base|Air Force Base|Air Force Station|Air Reserve Base|Air Station|Military Air Base|"
               r"Naval Air Base|Army Air Base|Army Air Field|Air Base|Airbase|International Airport|Military Airport|"
               r"Airport|Airfield|AFS|Field|PAF Base|Joint Base")
    name = re.sub(rf"\b({generic})\b|\bairbase\b", " ", name)
    return " ".join(name.split()).strip(" ,-")


def distinct(rows):
    """One base for each name and place."""
    kept = []
    for name, lat, lng in rows:
        if all(name != other[0] and abs(lat - other[1]) + abs(lng - other[2]) > 0.05 for other in kept):
            kept.append((name, lat, lng))
    return kept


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
    russia = [row for row in listed if row["country"] == "RU"]
    bases["RUS"] = looked_up(raw, names_in(raw, "base_rus", 0), russia, coords)
    korea = [row for row in listed if row["country"] == "KP"]
    bases["PRK"] = looked_up(raw, names_in(raw, "base_prk", 1), korea, coords)
    for cid, names in WITHOUT_AIRCRAFT.items():
        bases[cid] = [row for row in bases[cid] if not row[0].startswith(tuple(names))]
    by_code = {row["icao"]: row for row in listed}
    for cid, codes in ACTIVE.items():
        bases[cid] = [(name, float(by_code[code]["lat"]), float(by_code[code]["lon"])) for code, name in codes.items()]
    for cid, places in PLACES.items():
        bases[cid] = bases.get(cid, []) + places

    out = {}
    for cid, iso2 in ids.items():
        lost = NOT_HELD.get(cid, lambda lat, lng: False)
        here = [(row, float(row["lat"]), float(row["lon"])) for row in listed if row["country"] == iso2]
        here = [spot for spot in here if not lost(*spot[1:])]
        found = bases.get(cid, [])
        if cid not in ACTIVE and len(found) < 3:
            found = found + [(row["name"], lat, lng) for row, lat, lng in here if MILITARY.search(row["name"])]
        found = distinct([(short(name), lat, lng) for name, lat, lng in found])
        if len(found) < FEW_BASES:
            civil = [(short(row["city"] or row["name"]), lat, lng) for row, lat, lng in here if row["iata"]]
            civil = [spot for spot in civil if len(spot[0]) <= LONGEST and len(distinct(found + [spot])) > len(found)]
            found = distinct(found + spread(civil, FEW_BASES - len(found)))
        if found:
            out[cid] = [[name, round(lat, 3), round(lng, 3)] for name, lat, lng in found]
    return dict(sorted(out.items()))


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


def ports(raw, nodes, ids, coast):
    """Per country: [name, lng, lat, nearest node, naval 0/1]."""
    listed = literal(os.path.join(raw, "searoute", "data", "ports_dict.py"), "node_list")
    by_country = {}
    for (lng, lat), port in listed.items():
        by_country.setdefault(port["port"][:2], []).append((port["name"], lat, lng, port["port"], port.get("t")))

    def nearest(lat, lng):
        return min(range(len(nodes)), key=lambda i: km((lat, lng), (nodes[i][1], nodes[i][0])))

    out = {}
    for cid, iso2 in ids.items():
        here = by_the_sea(by_country.get(iso2, []), coast.get(cid), nodes)
        if not here:
            continue
        naval = []
        for code in NAVAL.get(cid, []):
            match = next((p for p in here if p[3] == code), None)
            if match:
                naval.append(match)
        naval += [(name, lat, lng, None, None) for name, lat, lng in NAVAL_PLACES.get(cid, [])]
        main = [p for p in here if p[4] == 1.0 and p not in naval] or [p for p in here if p not in naval]
        chosen = naval + spread(main, max(1, PORTS_PER_COUNTRY - len(naval)))
        out[cid] = [[name, round(lng, 2), round(lat, 2), nearest(lat, lng), int((name, lat, lng, code, t) in naval)]
                    for name, lat, lng, code, t in chosen]
    return out


def build(raw):
    with open(os.path.join(OUT, "countries.json"), encoding="utf-8") as handle:
        listed = json.load(handle)
    coastal = {c["id"]: c["iso2"] for c in listed if not c["landlocked"]}
    coast = coasts(os.path.join(OUT, "world.json"), {c["ccn3"]: c["id"] for c in listed})
    nodes, pairs = network(raw)
    sea = {"nodes": [[round(lng, 2), round(lat, 2)] for lng, lat in nodes],
           "edges": [x for (a, b), d in sorted(pairs.items()) for x in (a, b, d)],
           "ports": ports(raw, nodes, coastal, coast)}
    return air_bases(raw, {c["id"]: c["iso2"] for c in listed}), sea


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
                             "de Crimea ocupada— y Corea del Norte); en unos 80 países, bases elegidas a mano con las "
                             "coordenadas de airportsdata y Wikipedia; en el resto, aeródromos militares de "
                             "airportsdata (alguno puede estar cerrado) y aeropuertos civiles", "year": 2026,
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
