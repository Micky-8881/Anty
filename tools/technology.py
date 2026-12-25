"""Technology figures -> app/data/tech.json (and their sources).

Usage: python3 tools/technology.py RAW_DIR   (files from fetch.py)

What each country invests in research, exports and patents, how many of its
people live in cities, and which weapons it makes at home, each with the article
about it. A country without a figure has none here: nothing is filled in.
"""
import json
import os
import sys

from fleets import soup
from wikitable import expand_table

OUT = os.path.join(os.path.dirname(__file__), "..", "app", "data")
WIKI = "https://en.wikipedia.org/wiki/"
BANK = "https://data.worldbank.org/indicator/"

OLDEST = 2010  # a figure of an earlier year says nothing of today
MOST = {"rd": 10, "urban": 100}  # above this it is a mistake of the source

# key -> (indicator of the World Bank, decimals kept, name)
FIGURES = {
    "rd": ("GB.XPD.RSDV.GD.ZS", 2, "Banco Mundial: gasto en investigación y desarrollo (% del PIB)"),
    "hitech": ("TX.VAL.TECH.CD", 0, "Banco Mundial: exportaciones de alta tecnología (US$)"),
    "patents": ("IP.PAT.RESD", 0, "Banco Mundial: patentes que piden sus residentes en un año"),
    "urban": ("SP.URB.TOTL.IN.ZS", 1, "Banco Mundial: población que vive en ciudades (%)"),
}
SOURCES = {f"wb-{key}": {"name": name, "year": 2025, "url": BANK + indicator, "license": "CC BY 4.0"}
           for key, (indicator, _, name) in FIGURES.items()}
SOURCES |= {
    "wiki-rd": {"name": "Wikipedia: gasto en investigación por país (OCDE)", "year": 2024,
                "url": WIKI + "List_of_sovereign_states_by_research_and_development_spending"},
    "wiki-urban": {"name": "Wikipedia: población urbana por país (CIA)", "year": 2023,
                   "url": WIKI + "Urbanization_by_sovereign_state"},
}

# What each country makes at home, besides the aircraft and tanks of
# production.py: warships, submarines, missiles, air defence, drones and space
# launchers and, of the most advanced, fifth-generation fighters, strategic
# bombers, nuclear submarines, hypersonic missiles and satellite navigation of
# worldwide coverage. One example of each that is in service, with its article;
# the article names the country.
# Germany builds most of its satellites, and it is run from Germany and Italy.
GALILEO = ("satnav", "Galileo (UE)", "Galileo_(satellite_navigation)")
MAKES = {
    "USA": [("ship", "destructor Arleigh Burke", "Arleigh_Burke-class_destroyer"), ("submarine", "Virginia", "Virginia-class_submarine"),
            ("missile", "Tomahawk", "Tomahawk_missile"), ("defence", "Patriot", "MIM-104_Patriot"),
            ("drone", "MQ-9 Reaper", "General_Atomics_MQ-9_Reaper"), ("space", "Falcon 9", "Falcon_9"),
            ("stealth", "F-22 Raptor", "Lockheed_Martin_F-22_Raptor"), ("bomber", "B-2 Spirit", "Northrop_B-2_Spirit"),
            ("nuclearSub", "Ohio", "Ohio-class_submarine"), ("hypersonic", "Dark Eagle", "Long-Range_Hypersonic_Weapon"),
            ("satnav", "GPS", "Global_Positioning_System")],
    "CHN": [("ship", "destructor Type 055", "Type_055_destroyer"), ("submarine", "Type 039A", "Type_039A_submarine"),
            ("missile", "CJ-10", "CJ-10_(missile)"), ("defence", "HQ-9", "HQ-9"),
            ("drone", "Wing Loong II", "CAIG_Wing_Loong_II"), ("space", "Larga Marcha 5", "Long_March_5"),
            ("stealth", "J-20", "Chengdu_J-20"), ("bomber", "H-6", "Xi%27an_H-6"),
            ("nuclearSub", "Type 093", "Type_093_submarine"), ("hypersonic", "DF-17", "DF-17"), ("satnav", "BeiDou", "BeiDou")],
    "RUS": [("ship", "fragata Almirante Gorshkov", "Admiral_Gorshkov-class_frigate"), ("submarine", "Kilo", "Kilo-class_submarine"),
            ("missile", "Kalibr", "Kalibr_(missile_family)"), ("defence", "S-400", "S-400_missile_system"),
            ("drone", "Orion", "Kronshtadt_Orion"), ("space", "Soyuz-2", "Soyuz-2"),
            ("stealth", "Su-57", "Sukhoi_Su-57"), ("bomber", "Tu-160", "Tupolev_Tu-160"),
            ("nuclearSub", "Yasen", "Yasen-class_submarine"), ("hypersonic", "3M22 Zircon", "3M22_Zircon"), ("satnav", "GLONASS", "GLONASS")],
    "FRA": [("ship", "fragata FREMM", "FREMM_multipurpose_frigate"), ("submarine", "Scorpène", "Scorp%C3%A8ne-class_submarine"),
            ("missile", "Storm Shadow (SCALP)", "Storm_Shadow"), ("defence", "SAMP/T", "SAMP/T"),
            ("drone", "Patroller", "Safran_Patroller"), ("space", "Ariane 6", "Ariane_6"),
            ("nuclearSub", "Suffren", "Suffren-class_submarine"), GALILEO],
    "GBR": [("ship", "fragata Type 26", "Type_26_frigate"), ("submarine", "Astute", "Astute-class_submarine"),
            ("missile", "Storm Shadow", "Storm_Shadow"), ("defence", "Sky Sabre (CAMM)", "CAMM_(missile_family)"),
            ("nuclearSub", "Vanguard", "Vanguard-class_submarine")],
    "DEU": [("ship", "fragata F125", "Baden-W%C3%BCrttemberg-class_frigate"), ("submarine", "Type 212A", "Type_212A_submarine"),
            ("missile", "Taurus", "Taurus_KEPD_350"), ("defence", "IRIS-T", "IRIS-T"), GALILEO],
    "ITA": [("ship", "fragata FREMM", "FREMM_multipurpose_frigate"), ("missile", "Otomat", "Otomat"),
            ("defence", "SAMP/T", "SAMP/T"), ("drone", "Falco Xplorer", "Leonardo_Falco_Xplorer"), ("space", "Vega C", "Vega_C"),
            GALILEO],
    "ESP": [("ship", "fragata F-100", "%C3%81lvaro_de_Baz%C3%A1n-class_frigate"), ("submarine", "S-80 Plus", "S-80_Plus-class_submarine")],
    "SWE": [("ship", "corbeta Visby", "Visby-class_corvette"), ("submarine", "Gotland", "Gotland-class_submarine"),
            ("missile", "RBS 15", "RBS_15"), ("defence", "RBS 70", "RBS_70")],
    "NOR": [("missile", "NSM", "Naval_Strike_Missile"), ("defence", "NASAMS", "NASAMS")],
    "NLD": [("ship", "fragata De Zeven Provinciën", "De_Zeven_Provinci%C3%ABn-class_frigate")],
    "TUR": [("ship", "corbeta Ada", "Ada-class_corvette"), ("missile", "SOM", "SOM_(missile)"),
            ("defence", "Hisar", "Hisar_(missile_family)"), ("drone", "Bayraktar TB2", "Baykar_Bayraktar_TB2")],
    "ISR": [("missile", "Jericho", "Jericho_(missile)"), ("defence", "Cúpula de Hierro", "Iron_Dome"),
            ("drone", "Heron", "IAI_Heron"), ("space", "Shavit 2", "Shavit_2")],
    "IRN": [("ship", "fragata Moudge", "Moudge-class_frigate"), ("submarine", "Fateh", "Fateh-class_submarine"),
            ("missile", "Fateh-110", "Fateh-110"), ("defence", "Bavar-373", "Bavar-373"), ("drone", "Shahed 136", "HESA_Shahed_136"),
            ("space", "Qased", "Qased_(rocket)")],
    "IND": [("ship", "destructor Visakhapatnam", "Visakhapatnam-class_destroyer"), ("submarine", "Kalvari", "Kalvari-class_submarine_(2015)"),
            ("missile", "Agni-V", "Agni-V"), ("defence", "Akash", "Akash_(missile)"), ("space", "LVM3", "LVM3"),
            ("nuclearSub", "Arihant", "Arihant-class_submarine")],
    "PAK": [("missile", "Babur", "Babur_(cruise_missile)"), ("drone", "Burraq", "NESCOM_Burraq")],
    "KOR": [("ship", "destructor Sejong el Grande", "Sejong_the_Great-class_destroyer"), ("submarine", "Dosan Ahn Changho", "Dosan_Ahn_Changho-class_submarine"),
            ("missile", "Hyunmoo", "Hyunmoo"), ("defence", "M-SAM", "M-SAM"), ("space", "Nuri", "Nuri_(rocket)")],
    "PRK": [("ship", "destructor Choe Hyon", "Choe_Hyon-class_destroyer"), ("submarine", "Sinpo", "Sinpo-class_submarine"),
            ("missile", "Hwasong-17", "Hwasong-17"), ("defence", "Pongae-5", "Pongae-5"), ("space", "Chollima-1", "Chollima-1")],
    "JPN": [("ship", "fragata Mogami", "Mogami-class_frigate"), ("submarine", "Taigei", "Taigei-class_submarine"),
            ("missile", "Type 12", "Type_12_surface-to-ship_missile"), ("defence", "Type 03", "Type_03_Ch%C5%AB-SAM"), ("space", "H3", "H3_(rocket)")],
    "TWN": [("ship", "corbeta Tuo Chiang", "Tuo_Chiang-class_corvette"), ("submarine", "Hai Kun", "Hai_Kun-class_submarine"),
            ("missile", "Hsiung Feng III", "Hsiung_Feng_III"), ("defence", "Sky Bow", "Sky_Bow"), ("drone", "Albatross", "NCSIST_Albatross")],
    "UKR": [("missile", "Neptune", "R-360_Neptune"), ("drone", "An-196 Liutyi", "Liutyi")],
    "POL": [("defence", "Piorun", "Piorun_(missile)"), ("drone", "Warmate", "WB_Electronics_Warmate")],
    "BRA": [("ship", "fragata Tamandaré", "Tamandar%C3%A9-class_frigate"), ("submarine", "Riachuelo", "Riachuelo-class_submarine"), ("missile", "MANSUP", "MANSUP")],
    "ZAF": [("defence", "Umkhonto", "Umkhonto_(missile)")],
    "AUS": [("ship", "destructor Hobart", "Hobart-class_destroyer"), ("submarine", "Collins", "Collins-class_submarine")],
}


def figures(raw):
    """{country code of the source: {key: [value, year, source]}}"""
    rows = {}
    for key, (_, decimals, _) in FIGURES.items():
        with open(os.path.join(raw, f"wb_{key}.json"), encoding="utf-8") as handle:
            _, listed = json.load(handle)
        for item in listed:
            if item["value"] is None or int(item["date"]) < OLDEST or item["value"] > MOST.get(key, float("inf")):
                continue
            value = round(item["value"], decimals) if decimals else round(item["value"])
            rows.setdefault(item["countryiso3code"], {})[key] = [value, int(item["date"]), f"wb-{key}"]
    return rows


def taiwan(raw):
    """The World Bank does not list Taiwan: two of its figures come from Wikipedia."""
    row = {}
    for table in soup(raw, "rdspend").select("table.wikitable"):
        for cells in expand_table(table):
            if cells and cells[0] == "Taiwan" and len(cells) == 6:
                row["rd"] = [float(cells[3]), int(cells[5]), "wiki-rd"]
    for table in soup(raw, "urban").select("table.wikitable"):
        for cells in expand_table(table):
            if cells and cells[0] == "Taiwan":
                row["urban"] = [float(cells[2]), 2023, "wiki-urban"]
    return row


def build(raw, countries):
    listed = figures(raw)
    rows = {cid: listed[cid] for cid in sorted(countries.rows) if cid in listed}
    rows["TWN"] = taiwan(raw)
    for cid, items in MAKES.items():
        rows.setdefault(cid, {})["makes"] = {
            kind: {"model": model, "url": WIKI + article} for kind, model, article in items}
    return {cid: rows[cid] for cid in sorted(rows)}


def main(raw):
    from build_data import Countries

    rows = build(raw, Countries(raw))
    with open(os.path.join(OUT, "tech.json"), "w", encoding="utf-8") as handle:
        handle.write("{\n" + ",\n".join(
            f"{json.dumps(cid)}:{json.dumps(row, ensure_ascii=False, separators=(',', ':'))}"
            for cid, row in rows.items()) + "\n}\n")
    path = os.path.join(OUT, "sources.json")
    with open(path, encoding="utf-8") as handle:
        sources = json.load(handle)
    sources.update(SOURCES)
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(sources, handle, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main(sys.argv[1])
