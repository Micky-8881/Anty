"""Download every raw source into RAW_DIR (kept out of git).

Usage: python3 tools/fetch.py RAW_DIR
Files already present are not downloaded again. Requests are spaced out to
respect the sites; Wikipedia answers 429 when asked too fast.
"""
import io
import json
import os
import sys
import tarfile
import time
import urllib.parse

import requests

UA = "data-collection-script/1.0 (non-commercial)"
SIPRI_XLSX = "https://www.sipri.org/sites/default/files/SIPRI-Milex-data-1949-2025_v1.2.xlsx"
SIPRI_TOP100 = "https://www.sipri.org/sites/default/files/SIPRI-Top-100-2002-2025.xlsx"
WORLD_BANK = {"pop": "SP.POP.TOTL", "gdp": "NY.GDP.MKTP.CD", "gdpppp": "NY.GDP.MKTP.PP.CD",
              "manuf": "NV.IND.MANF.CD",
              # tools/technology.py
              "rd": "GB.XPD.RSDV.GD.ZS", "hitech": "TX.VAL.TECH.CD", "patents": "IP.PAT.RESD",
              "urban": "SP.URB.TOTL.IN.ZS",
              # tools/climate.py
              "co2": "EN.GHG.CO2.MT.CE.AR5",
              # tools/science.py
              "scientists": "SP.POP.SCIE.RD.P6"}
PLACES = "https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_populated_places.zip"
NPM = {"world-countries": "5.1.0", "world-atlas": "2.0.2"}

# key -> article titles, tried in order
WIKI = {
    "equipment": ["List of countries by level of military equipment"],
    "personnel": ["List of countries by number of military and paramilitary personnel"],
    "nukes": ["List of states with nuclear weapons"],
    "deployments": ["United States military deployments"],
    "population": ["List of countries and dependencies by population"],
    "gdp": ["List of countries by GDP (nominal)"],
    "mbt": ["List of main battle tanks by country"],
    "carriers": ["List of aircraft carriers"],
    "subs": ["List of submarine classes in service"],
    "air_USA": ["List of active United States military aircraft"],
    "air_CHN": ["List of active People's Liberation Army aircraft"],
    "air_RUS": ["List of active Russian military aircraft"],
    "air_IND": ["List of active Indian military aircraft"],
    "air_JPN": ["List of active Japanese military aircraft"],
    "air_KOR": ["Republic of Korea Air Force"],
    "air_PRK": ["Korean People's Army Air and Anti-Air Force"],
    "air_GBR": ["List of active United Kingdom military aircraft"],
    "air_FRA": ["List of active French military aircraft"],
    "air_DEU": ["German Air Force"],
    "air_ITA": ["List of active Italian military aircraft"],
    "air_TUR": ["List of active Turkish military aircraft"],
    "air_ISR": ["Israeli Air Force"],
    "air_IRN": ["Islamic Republic of Iran Air Force"],
    "air_PAK": ["Pakistan Air Force"],
    "air_SAU": ["Royal Saudi Air Force"],
    "air_EGY": ["Egyptian Air Force"],
    "air_BRA": ["List of active Brazilian military aircraft"],
    "air_ARG": ["List of active Argentine military aircraft", "Argentine Air Force"],
    "air_CHL": ["List of active Chilean military aircraft", "Chilean Air Force"],
    "air_PER": ["List of active Peruvian military aircraft", "Peruvian Air Force"],
    "air_COL": ["List of active Colombian military aircraft", "Colombian Aerospace Force"],
    "air_MEX": ["List of active Mexican military aircraft", "Mexican Air Force"],
    "air_VEN": ["List of active Venezuelan military aircraft", "Venezuelan Air Force"],
    "air_UKR": ["List of active Ukrainian military aircraft", "Ukrainian Air Force"],
    "air_POL": ["List of active Polish military aircraft", "Polish Air Force"],
    "air_TWN": ["List of active Republic of China military aircraft", "Republic of China Air Force"],
    "air_AUS": ["List of active Australian military aircraft", "Royal Australian Air Force"],
    "air_CAN": ["List of active Canadian military aircraft", "Royal Canadian Air Force"],
    "air_ESP": ["List of active Spanish military aircraft", "Spanish Air and Space Force"],
    "air_IDN": ["List of active Indonesian military aircraft", "Indonesian Air Force"],
    "air_VNM": ["List of active Vietnamese military aircraft", "Vietnam People's Air Force"],
    "steel": ["List of countries by steel production"],
    # what the World Bank does not give for Taiwan (tools/technology.py)
    "rdspend": ["List of sovereign states by research and development spending"],
    "urban": ["Urbanization by sovereign state"],
    # fleet lists and Chinese ship classes (tools/fleets.py)
    "fleet_usa": ["List of current ships of the United States Navy"],
    "fleet_rus": ["List of active Russian Navy ships"],
    "fleet_jpn": ["List of active Japan Maritime Self-Defense Force ships"],
    "fleet_ind": ["List of active Indian Navy ships"],
    "fleet_kor": ["List of active Republic of Korea Navy ships"],
    "fleet_gbr": ["List of active Royal Navy ships"],
    "fleet_fra": ["List of active French Navy ships"],
    "fleet_ita": ["List of active Italian Navy ships"],
    "fleet_deu": ["List of active German Navy ships"],
    "fleet_esp": ["List of active Spanish Navy ships"],
    "fleet_chn": ["List of active People's Liberation Army Navy ships"],
    "fleet_tur": ["List of active Turkish Navy ships"],
    "fleet_twn": ["List of active Republic of China Navy ships"],
    "fleet_aus": ["List of current ships of the Royal Australian Navy"],
    "fleet_idn": ["List of active Indonesian Navy ships"],
    "fleet_pak": ["List of active Pakistan Navy ships"],
    "fleet_nld": ["List of active Royal Netherlands Navy ships"],
    "fleet_rfa": ["Royal Fleet Auxiliary"],
    "fleet_type055": ["Type 055 destroyer"],
    "fleet_type052d": ["Type 052D destroyer"],
    "fleet_type054a": ["Type 054A frigate"],
    "fleet_type054b": ["Type 054B frigate"],
    "fleet_type056": ["Type 056 corvette"],
    "fleet_type075": ["Type 075 landing helicopter dock"],
    "fleet_type071": ["Type 071 amphibious transport dock"],
    "fleet_type039a": ["Type 039A submarine"],
    "fleet_type093": ["Type 093 submarine"],
    "fleet_fujian": ["Chinese aircraft carrier Fujian"],
}

session = requests.Session()
session.headers["User-Agent"] = UA


def get(url, pause):
    for attempt in range(5):
        try:
            response = session.get(url, timeout=90)
        except requests.RequestException as error:
            print("  retry after", type(error).__name__, flush=True)
            time.sleep(20)
            continue
        if response.status_code == 429:
            time.sleep(int(response.headers.get("retry-after", "20")) + 10)
            continue
        time.sleep(pause)
        return response
    return None


def save(path, content):
    with open(path, "wb") as handle:
        handle.write(content)


def coordinates(titles):
    """{article: [latitude, longitude]}, asked to the Wikipedia API forty at a time."""
    found = {}
    for start in range(0, len(titles), 40):
        part = titles[start:start + 40]
        url = "https://en.wikipedia.org/w/api.php?" + urllib.parse.urlencode({
            "action": "query", "format": "json", "formatversion": 2, "redirects": 1,
            "prop": "coordinates", "colimit": "max", "titles": "|".join(part)})
        query = get(url, 3).json()["query"]
        moved = {m["from"]: m["to"] for key in ("normalized", "redirects") for m in query.get(key, [])}
        pages = {p["title"]: p.get("coordinates") for p in query["pages"]}
        for title in part:
            target = title
            while target in moved:
                target = moved[target]
            if pages.get(target):
                found[title] = [pages[target][0]["lat"], pages[target][0]["lon"]]
            else:
                print("  no coordinates:", title, flush=True)
    return found


def main(raw):
    from posts import place_titles

    os.makedirs(raw, exist_ok=True)
    path = os.path.join(raw, "places.json")
    if not os.path.exists(path):
        save(path, json.dumps(coordinates(place_titles())).encode())
        print(path, flush=True)
    path = os.path.join(raw, "ne_places.zip")
    if not os.path.exists(path):
        save(path, get(PLACES, 1).content)
        print(path, flush=True)
    for key, titles in WIKI.items():
        path = os.path.join(raw, f"w_{key}.html")
        if os.path.exists(path):
            continue
        for title in titles:
            url = "https://en.wikipedia.org/wiki/" + urllib.parse.quote(title.replace(" ", "_"))
            response = get(url, 11)
            print(key, response.status_code if response is not None else "failed", title, flush=True)
            if response is not None and response.status_code == 200:
                save(path, response.content)
                break
    for key, indicator in WORLD_BANK.items():
        path = os.path.join(raw, f"wb_{key}.json")
        if not os.path.exists(path):
            url = (f"https://api.worldbank.org/v2/country/all/indicator/{indicator}"
                   "?format=json&per_page=400&mrnev=1")
            save(path, get(url, 1).content)
            print(path, flush=True)
    for name, url in (("sipri_milex", SIPRI_XLSX), ("sipri_top100", SIPRI_TOP100)):
        path = os.path.join(raw, f"{name}.xlsx")
        if not os.path.exists(path):
            save(path, get(url, 10).content)
            print(path, flush=True)
    for name, version in NPM.items():
        target = os.path.join(raw, "npm", name)
        if not os.path.exists(target):
            url = f"https://registry.npmjs.org/{name}/-/{name}-{version}.tgz"
            with tarfile.open(fileobj=io.BytesIO(get(url, 1).content), mode="r:gz") as archive:
                archive.extractall(target, filter="data")
            print(target, flush=True)


if __name__ == "__main__":
    main(sys.argv[1])
