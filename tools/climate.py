"""Emissions of CO2 -> app/data/climate.json (and their sources).

Usage: python3 tools/climate.py RAW_DIR   (files from fetch.py)

Millions of tonnes that each country emitted in the last year published, without
what forests and land take or give, and the total of the world. A country without
a figure has none here: nothing is filled in.
"""
import json
import os
import sys

OUT = os.path.join(os.path.dirname(__file__), "..", "app", "data")
BANK = "https://data.worldbank.org/indicator/"
SOURCES = {
    "wb-co2": {"name": "Banco Mundial: emisiones de CO2 sin bosques ni usos del suelo (millones de toneladas)", "year": 2024,
               "url": BANK + "EN.GHG.CO2.MT.CE.AR5", "license": "CC BY 4.0"},
    "wb-popgrowth": {"name": "Banco Mundial: crecimiento anual de la población del mundo (%)", "year": 2025,
                     "url": BANK + "SP.POP.GROW", "license": "CC BY 4.0"},
}


def build(rows, known):
    """`rows` as the World Bank gives them, one for each country or group; `known` are the codes of the game."""
    found = {row["countryiso3code"]: row for row in rows if row["value"] is not None}
    world = found["WLD"]
    co2 = {}
    for cid in sorted(known & set(found)):
        if found[cid]["date"] != world["date"]:
            continue  # an older figure cannot be compared with the total
        co2[cid] = round(found[cid]["value"], 2)
    return {"year": int(world["date"]), "world": round(world["value"], 1), "co2": co2}


def main(raw):
    with open(os.path.join(OUT, "countries.json"), encoding="utf-8") as handle:
        known = {country["id"] for country in json.load(handle)}
    with open(os.path.join(raw, "wb_co2.json"), encoding="utf-8") as handle:
        rows = json.load(handle)[1]
    with open(os.path.join(OUT, "climate.json"), "w", encoding="utf-8") as handle:
        json.dump(build(rows, known), handle, separators=(",", ":"))
    path = os.path.join(OUT, "sources.json")
    with open(path, encoding="utf-8") as handle:
        sources = json.load(handle)
    sources.update(SOURCES)
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(sources, handle, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main(sys.argv[1])
