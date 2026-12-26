"""Scientists of each country -> app/data/science.json (and their sources).

Usage: python3 tools/science.py RAW_DIR   (files from fetch.py)

Researchers for every million people, in the last year published. A country
without a figure, or with one that is too old, has none here: nothing is filled in.
"""
import json
import os
import sys

OUT = os.path.join(os.path.dirname(__file__), "..", "app", "data")
BANK = "https://data.worldbank.org/indicator/"
OLDEST = 2010  # a figure of an earlier year says nothing of today
SOURCES = {
    "wb-scientists": {"name": "Banco Mundial: investigadores por cada millón de habitantes", "year": 2025,
                      "url": BANK + "SP.POP.SCIE.RD.P6", "license": "CC BY 4.0"},
    "wb-deflator": {"name": "Banco Mundial: precios de Estados Unidos (deflactor del PIB), para pasar dólares de 1996 a 2025",
                    "year": 2025, "url": BANK + "NY.GDP.DEFL.ZS?locations=US", "license": "CC BY 4.0"},
    "atom-iraq": {"name": "Physics Today: programa nuclear de Irak (7.000 científicos y 20.000 trabajadores, 1981–1991)", "year": 1992,
                  "url": "https://physicstoday.aip.org/features/iraqs-secret-nuclear-weapons-program", "license": "según el autor"},
    "atom-sanctions": {"name": "Tesoro de Estados Unidos: la economía de Irán, un 20 % menor por las sanciones", "year": 2015,
                       "url": "https://home.treasury.gov/news/press-releases/jl0129", "license": "dominio público"},
    "atom-embargo": {"name": "Arms Control Association: vuelven las sanciones de la ONU a Irán, con embargo de armas (2025)", "year": 2025,
                     "url": "https://www.armscontrol.org/act/2025-10/news/iran-suspend-iaea-deal-after-un-sanctions-return",
                     "license": "según el autor"},
    "atom-strike": {"name": "Military Times: los ataques de junio de 2025 retrasan el programa de Irán de uno a dos años", "year": 2025,
                    "url": "https://www.militarytimes.com/news/your-military/2025/07/03/us-strikes-set-back-irans-nuclear-program-up-to-2-years-dod-says/",
                    "license": "según prensa"},
    "atom-osirak": {"name": "Wikipedia: ataque al reactor de Irak (1981)", "year": 1981,
                    "url": "https://en.wikipedia.org/wiki/Operation_Opera", "license": "CC BY-SA 4.0"},
    "atom-kibar": {"name": "Wikipedia: ataque al reactor de Siria (2007)", "year": 2007,
                   "url": "https://en.wikipedia.org/wiki/Operation_Outside_the_Box", "license": "CC BY-SA 4.0"},
    "atom-deal": {"name": "Wikipedia: acuerdo nuclear con Irán (2015)", "year": 2015,
                  "url": "https://en.wikipedia.org/wiki/Joint_Comprehensive_Plan_of_Action", "license": "CC BY-SA 4.0"},
    "atom-africa": {"name": "Wikipedia: Sudáfrica desmonta sus seis bombas atómicas", "year": 1994,
                    "url": "https://en.wikipedia.org/wiki/South_Africa_and_weapons_of_mass_destruction", "license": "CC BY-SA 4.0"},
}


def build(rows, known):
    """`rows` as the World Bank gives them, one for each country or group; `known` are the codes of the game."""
    found = {}
    for row in rows:
        if row["value"] is not None and row["countryiso3code"] in known and int(row["date"]) >= OLDEST:
            found[row["countryiso3code"]] = [round(row["value"], 1), int(row["date"])]
    return {cid: found[cid] for cid in sorted(found)}


def main(raw):
    with open(os.path.join(OUT, "countries.json"), encoding="utf-8") as handle:
        known = {country["id"] for country in json.load(handle)}
    with open(os.path.join(raw, "wb_scientists.json"), encoding="utf-8") as handle:
        rows = json.load(handle)[1]
    with open(os.path.join(OUT, "science.json"), "w", encoding="utf-8") as handle:
        json.dump(build(rows, known), handle, separators=(",", ":"))
    path = os.path.join(OUT, "sources.json")
    with open(path, encoding="utf-8") as handle:
        sources = json.load(handle)
    sources.update(SOURCES)
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(sources, handle, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main(sys.argv[1])
