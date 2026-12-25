"""Download every raw source into RAW_DIR (kept out of git).

Usage: python3 tools/fetch.py RAW_DIR
Files already present are not downloaded again. Requests are spaced out to
respect the sites; Wikipedia answers 429 when asked too fast.
"""
import io
import os
import sys
import tarfile
import time
import urllib.parse

import requests

UA = "anty-war-sim/0.1 (data collection script; private non-commercial project)"
SIPRI_XLSX = "https://www.sipri.org/sites/default/files/SIPRI-Milex-data-1949-2025_v1.2.xlsx"
WORLD_BANK = {"pop": "SP.POP.TOTL", "gdp": "NY.GDP.MKTP.CD"}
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


def main(raw):
    os.makedirs(raw, exist_ok=True)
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
    path = os.path.join(raw, "sipri_milex.xlsx")
    if not os.path.exists(path):
        save(path, get(SIPRI_XLSX, 10).content)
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
