"""Troops the United States keeps abroad, by host."""
import os

from bs4 import BeautifulSoup

from wikitable import expand_table, parse_number

SOURCE = "us-deploy"
MINIMUM = 100  # smaller posts are embassy guards and liaison teams
# Places that are not countries: id, latitude, longitude.
TERRITORIES = {"guam": ("GUM", 13.44, 144.79), "alaska": ("US-AK", 64.2, -149.5),
               "hawaii": ("US-HI", 21.3, -157.86), "puerto rico": ("PRI", 18.22, -66.59)}


def parse_bases(html, find_country):
    """Rows {host, troops, army, navy, air, marines} from the deployment tables."""
    found = []
    for table in BeautifulSoup(html, "lxml").select("table.wikitable"):
        grid = expand_table(table)
        if not grid or not grid[0] or grid[0][0] != "Jurisdiction":
            continue
        header = grid[0]
        columns = {key: header.index(title) for key, title in
                   (("troops", "Total"), ("army", "Army"), ("navy", "Navy"), ("air", "USAF"), ("marines", "USMC"))}
        for row in grid[1:]:
            territory = TERRITORIES.get(row[0].lower())
            host = territory[0] if territory else find_country(row[0])
            values = {key: parse_number(row[index]) or 0 for key, index in columns.items()}
            if host and host != "USA" and values["troops"] >= MINIMUM:
                found.append({"host": host, **values})
    return found


def load_bases(raw, countries):
    with open(os.path.join(raw, "w_deployments.html"), encoding="utf-8") as handle:
        found = parse_bases(handle.read(), countries.find)
    places = {code: (lat, lng) for code, lat, lng in TERRITORIES.values()}
    bases = []
    for entry in found:
        host = entry["host"]
        lat, lng = places.get(host) or (countries.rows[host]["lat"], countries.rows[host]["lng"])
        bases.append({"owner": "USA", **entry, "lat": lat, "lng": lng, "src": SOURCE})
    return bases
