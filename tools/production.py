"""Industry figures -> app/data/industry.json (and their sources).

Usage: python3 tools/production.py RAW_DIR   (files from fetch.py)

Published production rates are written here by hand, each with where it comes
from. `press` marks a figure read only through a search summary of the page,
`wartime` one already measured during mobilisation (the model does not raise it
again) and `capacity` a maximum of the line, not what it builds today.
"""
import json
import os
import sys

import openpyxl

from fleets import CHINA_CLASSES, LISTS, load_ships, soup
from wikitable import expand_table

OUT = os.path.join(os.path.dirname(__file__), "..", "app", "data")
WIKI = "https://en.wikipedia.org/wiki/"

SOURCES = {
    "wb-mva": {"name": "Banco Mundial (manufactura, valor agregado)", "year": 2025,
               "url": "https://data.worldbank.org/indicator/NV.IND.MANF.CD", "license": "CC BY 4.0"},
    "worldsteel": {"name": "Wikipedia: producción de acero por país (worldsteel)", "year": 2025,
                   "url": WIKI + "List_of_countries_by_steel_production"},
    "sipri-top100": {"name": "SIPRI: 100 mayores empresas de armas", "year": 2025,
                     "url": "https://www.sipri.org/databases/armsindustry", "license": "uso no comercial con cita"},
    "yards": {"name": "UNCTAD, El transporte marítimo en 2025: buques mercantes entregados en 2024", "year": 2024,
              "url": "https://unctad.org/system/files/official-document/rmt2025ch2_en.pdf"},
    "yards-small": {"name": "StatRanker, con datos de la UNCTAD: buques mercantes entregados en 2024", "year": 2024,
                    "url": "https://statranker.org/economy/global-shipbuilding-industry-in-2025-top-10-leading-countries/"},
    "yards-sgp": {"name": "National Maritime Foundation, con datos de la UNCTAD: buques mercantes entregados en 2024",
                  "year": 2024,
                  "url": "https://maritimeindia.org/enhancing-indias-shipbuilding-capacity-an-offshoring-strategy/"},
    # What a campaign pays and gets (app/js/engine/params.js).
    "price-tank": {"name": "Wikipedia: K2 Black Panther (8,5 M US$ de 2009; Polonia pagó 3.370 M US$ por 180, entregados de 2022 a 2025)",
                   "year": 2025, "url": WIKI + "K2_Black_Panther"},
    "price-aircraft": {"name": "Wikipedia: F-35A Lightning II (92 M US$ cada uno, lotes 18 y 19)", "year": 2026,
                       "url": WIKI + "Lockheed_Martin_F-35_Lightning_II"},
    "price-frigate": {"name": "Wikipedia: fragata FREMM italiana (598 M € cada una)", "year": 2016,
                      "url": WIKI + "FREMM_multipurpose_frigate"},
    "price-amphib": {"name": "Wikipedia: buques de desembarco de la clase San Antonio (1.602 M US$ cada uno)", "year": 2012,
                     "url": WIKI + "San_Antonio-class_amphibious_transport_dock"},
    "price-carrier": {"name": "National Audit Office: dos portaaviones Queen Elizabeth (6.400 M de libras)", "year": 2020,
                      "url": "https://www.nao.org.uk/wp-content/uploads/2020/06/007678-001-Carrier-Strike-preparing-for-deployment.pdf",
                      "license": "Open Government Licence"},
    "price-destroyer": {"name": "Servicio de Investigación del Congreso: destructores DDG-51 (5.410,8 M US$ por dos en 2026)", "year": 2025,
                        "url": "https://www.everycrsreport.com/files/2025-12-05_RL32109_6621cc81ef26f13a96a96019be1dad8d063c37b6.html",
                        "license": "dominio público"},
    "price-submarine": {"name": "Shephard Media: seis submarinos Type 212CD (5.500 M €)", "year": 2021,
                        "url": "https://www.shephardmedia.com/news/naval-warfare/germany-norway-order-six-type-212cd-submarines/",
                        "license": "según prensa"},
    "price-fighter-6": {"name": "Servicio de Investigación del Congreso: caza de sexta generación (hasta 300 M US$ cada uno según la CBO)",
                        "year": 2018, "url": "https://www.everycrsreport.com/reports/IF12805.html", "license": "dominio público"},
    "price-cruise": {"name": "NAVAIR: misil Tomahawk (3,64 M US$ de 2026)", "year": 2026,
                     "url": "https://www.navair.navy.mil/product/Tomahawk", "license": "según prensa"},
    "price-hypersonic": {"name": "CBO: misiles hipersónicos (41 M US$ cada uno si se compran 300)", "year": 2023,
                         "url": "https://www.cbo.gov/publication/58255", "license": "dominio público"},
    "price-warhead": {"name": "Military Times: programa de la bomba B61-12 (8.250 M US$; Stimson cuenta unas 480)", "year": 2016,
                      "url": "https://www.militarytimes.com/news/2016/10/19/updated-b61-nuclear-bomb-to-cost-8-25-billion/",
                      "license": "según prensa"},
    "tech-nuclear-us": {"name": "Brookings: Proyecto Manhattan (20.000 M US$ de 1996)", "year": 1998,
                        "url": "https://www.brookings.edu/the-costs-of-the-manhattan-project/", "license": "según el autor"},
    "tech-nuclear-1": {"name": "CNBC: programa nuclear de Corea del Norte (de 1.000 a 3.000 M US$ según Corea del Sur)", "year": 2017,
                         "url": "https://www.cnbc.com/2017/07/20/less-than-one-aircraft-carrier-the-cost-of-north-koreas-nukes.html",
                         "license": "según prensa"},
    "tech-industry-1": {"name": "TrendForce: fábrica sin luces de Xiaomi en Changping (2.400 M de yuanes, unos 330 M US$)", "year": 2024,
                        "url": "https://www.trendforce.com/news/2024/07/09/news-featuring-mix-fold-4-xiaomis-smart-factory-opens-with-10-million-annual-flagship-smartphone-capacity/",
                        "license": "según prensa"},
    "tech-clean-1": {"name": "Banco Mundial: segunda y tercera fase del complejo solar Noor, en Marruecos (2.677 M US$)", "year": 2014,
                     "url": "https://projects.worldbank.org/en/projects-operations/project-detail/P131256", "license": "CC BY 4.0"},
    "tech-clean-2": {"name": "PV Tech: planta de hidrógeno verde de NEOM (8.400 M US$)", "year": 2023,
                     "url": "https://www.pv-tech.org/saudi-4gw-green-hydrogen-project-secures-us8-4-billion-in-financial-close/",
                     "license": "según prensa"},
    "tech-clean-3": {"name": "Physics World: reactor de fusión ITER (5.000 M € más en 2024, sobre los 18.000 a 22.000 M previstos)", "year": 2024,
                     "url": "https://physicsworld.com/a/iter-fusion-reactor-hit-by-massive-decade-long-delay-and-e5bn-price-hike/",
                     "license": "según prensa"},
    "wb-investment": {"name": "Banco Mundial: inversión de cada país (% del PIB)", "year": 2019,
                      "url": "https://data.worldbank.org/indicator/NE.GDI.TOTL.ZS", "license": "CC BY 4.0"},
    "wb-growth": {"name": "Banco Mundial: crecimiento anual del PIB (%)", "year": 2019,
                  "url": "https://data.worldbank.org/indicator/NY.GDP.MKTP.KD.ZG", "license": "CC BY 4.0"},
    "wb-milex": {"name": "Banco Mundial: gasto militar (% del PIB)", "year": 2025,
                 "url": "https://data.worldbank.org/indicator/MS.MIL.XPND.GD.ZS", "license": "CC BY 4.0"},
    "wb-revenue": {"name": "Banco Mundial: ingresos del gobierno (% del PIB)", "year": 2024,
                   "url": "https://data.worldbank.org/indicator/GC.REV.XGRT.GD.ZS", "license": "CC BY 4.0"},
    "usa-aircraft-ww2": {"name": "Wikipedia: aviones fabricados por Estados Unidos en la Segunda Guerra Mundial", "year": 1944,
                         "url": WIKI + "United_States_aircraft_production_during_World_War_II"},
    # What the research of a campaign costs (app/js/engine/arsenal.js).
    "tech-fighters-1": {"name": "Wikipedia: KAI KF-21 (desarrollo: 8,8 billones de wones, unos 7.800 M US$)", "year": 2026,
                        "url": WIKI + "KAI_KF-21_Boramae"},
    "tech-fighters-2": {"name": "Wikipedia: Boeing F-47 (contrato de más de 20.000 M US$)", "year": 2025,
                        "url": WIKI + "Boeing_F-47"},
    "tech-bombers-1": {"name": "The Diplomat: diez Tu-160M por 160.000 M de rublos", "year": 2018,
                       "url": "https://thediplomat.com/2018/01/russia-orders-first-10-upgraded-supersonic-nuclear-capable-bombers", "license": "según prensa"},
    "tech-bombers-2": {"name": "Military Aerospace: desarrollo del B-21 (25.100 M US$ de 2019)", "year": 2021,
                       "url": "https://www.militaryaerospace.com/defense-executive/article/14222047/b-21-bomber-costs", "license": "según prensa"},
    "tech-ships-1": {"name": "Wikipedia: submarinos de la clase Suffren (10.420 M € de 2014 por seis)", "year": 2014,
                     "url": WIKI + "Suffren-class_submarine"},
    "tech-ships-2": {"name": "Wikipedia: acorazados de la clase Trump (el primero, 23.400 M US$ según la CBO)", "year": 2026,
                     "url": WIKI + "Trump-class_battleship"},
    "tech-land-1": {"name": "Wikipedia: Altay (contrato de unos 500 M US$ con cuatro prototipos)", "year": 2007,
                    "url": WIKI + "Altay_(tank)"},
    "tech-drones-1": {"name": "Wikipedia: Dassault nEUROn (405 M €)", "year": 2012,
                      "url": WIKI + "Dassault_nEUROn"},
    "tech-drones-3": {"name": "Air & Space Forces Magazine: programa de drones autónomos CCA (8.900 M US$ de 2025 a 2029)", "year": 2024,
                      "url": "https://airandspaceforces.com/?p=218491", "license": "según prensa"},
    "tech-think-1": {"name": "EurekAlert: superordenador JUPITER (500 M € con seis años de uso)", "year": 2023,
                     "url": "https://www.eurekalert.org/news-releases/1003668", "license": "según prensa"},
    "tech-think-2": {"name": "Comisión Europea: InvestAI (20.000 M € para cuatro fábricas de inteligencia artificial)", "year": 2025,
                     "url": "https://digital-skills-jobs.europa.eu/en/latest/news/commission-launches-new-investai-initiative-mobilise-eu200-billion-investment-ai"},
    "tech-teach-1": {"name": "Physics Today: campus de la universidad KAUST (más de 3.000 M US$)", "year": 2009,
                     "url": "https://physicstoday.aip.org/news/saudi-arabia-sets-up-research-university", "license": "según prensa"},
    "tech-teach-2": {"name": "Gobierno de Alemania: Estrategia de Excelencia (533 M € al año hasta 2025)", "year": 2025,
                     "url": "https://www.bmftr.bund.de/EN/Research/ScienceSystem/HigherEducationInstitutions/ExcellenceStrategy/excellencestrategy.html"},
    "tech-roads-1": {"name": "Wikipedia: alta velocidad de Barcelona a Figueres (131 km por 3.700 M €)", "year": 2013,
                     "url": WIKI + "High-speed_rail_in_Spain"},
    "tech-roads-2": {"name": "JR Central: tren magnético de Tokio a Nagoya (11 billones de yenes)", "year": 2025,
                     "url": "https://global.jr-central.co.jp/en/news/_pdf/2025/0008.pdf"},
    "tech-space-1": {"name": "Wikipedia: Ariane 6 (4.000 M € previstos en 2013)", "year": 2013,
                     "url": WIKI + "Ariane_6"},
    "tech-space-2": {"name": "Wikipedia: SpaceX Starship (más de 15.000 M US$)", "year": 2026,
                     "url": WIKI + "SpaceX_Starship"},
    "exascale": {"name": "Wikipedia: superordenadores de exaescala", "year": 2026,
                 "url": WIKI + "Exascale_computing"},
    "fast-trains": {"name": "Wikipedia: países con trenes de alta velocidad", "year": 2026,
                    "url": WIKI + "High-speed_rail"},
    "price-tank-2": {"name": "Defence Industry Europe: Leopard 2A8 para Alemania (27,6 M € cada uno en el pedido de 105)", "year": 2024,
                     "url": "https://defence-industry.eu/germany-orders-75-more-leopard-2a8-main-battle-tanks-from-knds-in-deal-worth-about-e2-billion/", "license": "según prensa"},
    "price-uav": {"name": "Wikipedia: Bayraktar TB2 (de 5 a 5,5 M US$)", "year": 2022,
                  "url": WIKI + "Baykar_Bayraktar_TB2"},
    "price-auto": {"name": "Military Times: dron autónomo CCA (menos de 30 M US$ cada uno)", "year": 2026,
                   "url": "https://militarytimes.com/news/your-military/2026/04/30/from-prototypes-to-production-us-air-force-seeks-nearly-1b-for-initial-cca-procurement/", "license": "según prensa"},
    "price-interceptor": {"name": "Army Recognition: satélite interceptor según la CBO (unos 33 M US$)", "year": 2026,
                          "url": "https://www.armyrecognition.com/news/army-news/2026/u-s-budget-office-estimates-golden-dome-space-based-interceptors-at-33-million-each", "license": "según prensa"},
    "interceptors": {"name": "The War Zone: 7.800 interceptores en el espacio, según la CBO", "year": 2026,
                     "url": "https://www.twz.com/space/7800-interceptors-in-space-at-core-of-1-2-trillion-golden-dome-cost-estimate.md", "license": "según prensa"},
    "tech-land-2": {"name": "Army Recognition: presupuesto del tanque M1E3 (723,5 M US$ en 2026 y 474 M en 2027)", "year": 2026,
                    "url": "https://armyrecognition.com/news/army-news/2026/u-s-army-accelerates-m1e3-abrams-tank-with-474m-funding-ahead-of-2028-production", "license": "según prensa"},
    "tech-missiles-1": {"name": "Wikipedia: BrahMos (capital inicial de 250 M US$)", "year": 1998,
                        "url": WIKI + "BrahMos"},
    "tech-missiles-2": {"name": "Military.com: programa hipersónico LRHW (10.300 M US$)", "year": 2024,
                        "url": "https://military.com/daily-news/2024/07/30/pentagon-holding-back-hypersonic-weapons-risks-gao-says.html", "license": "según prensa"},
    "tech-shield-1": {"name": "Wikipedia: Arrow 3 (700 a 800 M US$ en tres años)", "year": 2011,
                      "url": WIKI + "Arrow_3"},
    "tech-shield-2": {"name": "Wikipedia: Golden Dome (175.000 M US$ según la Casa Blanca; hasta 1,2 billones según la CBO)", "year": 2026,
                      "url": WIKI + "Golden_Dome_(missile_defense_system)"},
    "tech-bombs-1": {"name": "StrategyPage: bomba GBU-57 (más de 400 M US$ hasta 2018)", "year": 2018,
                     "url": "https://www.strategypage.com/htmw/htairw/20180312.aspx", "license": "según prensa"},
    "missile-defence": {"name": "Wikipedia: sistemas contra misiles balísticos por país", "year": 2026,
                        "url": WIKI + "Anti-ballistic_missile"},
    "giant-bombs": {"name": "Wikipedia: la mayor bomba convencional rusa, probada en 2007", "year": 2026,
                    "url": WIKI + "Father_of_All_Bombs"},
    "prod-j20": {"name": "Wikipedia: Chengdu J-20 (100–120 al año)", "year": 2025, "url": WIKI + "Chengdu_J-20"},
    "prod-rusi": {"name": "RUSI: poder aéreo ruso y chino (J-16 y J-15, según prensa)", "year": 2025,
                  "url": "https://www.rusi.org/explore-our-research/publications/insights-papers/evolution-russian-and-chinese-air-power-threats",
                  "license": "según prensa"},
    "prod-f35": {"name": "Wikipedia: F-35 (ritmo pleno de 156 al año)", "year": 2024,
                 "url": WIKI + "Lockheed_Martin_F-35_Lightning_II"},
    "prod-rus-air": {"name": "Militär Aktuell: aviones de combate entregados por Rusia", "year": 2025,
                     "url": "https://militaeraktuell.at/en/russia-2025-was-a-record-year-for-fighter-aircraft-production/",
                     "license": "según prensa"},
    "prod-rafale": {"name": "Dassault Aviation: resultados anuales (26 Rafale entregados)", "year": 2025,
                    "url": "https://live.euronext.com/en/products/equities/company-news/2026-03-04-dassault-aviation-2025-annual-results-financial-release",
                    "license": "según prensa"},
    "prod-tejas": {"name": "Wikipedia: HAL Tejas (16 al año)", "year": 2024, "url": WIKI + "HAL_Tejas"},
    "prod-jf17": {"name": "Wikipedia: JF-17 (16 al año)", "year": 2016, "url": WIKI + "CAC/PAC_JF-17_Thunder"},
    "prod-abrams": {"name": "Wikipedia: M1 Abrams (109 al año, presupuesto del Ejército de EE. UU.)", "year": 2023,
                    "url": WIKI + "M1_Abrams"},
    "prod-t90": {"name": "Defence Express: T-90M según la inteligencia ucraniana", "year": 2025,
                 "url": "https://en.defence-ua.com/industries/russia_produces_up_to_250_t_90ms_and_150_t_80bvms_per_year_so_how_is_its_tank_force_regeneration_really_progressing-16512.html",
                 "license": "según prensa"},
    "prod-k2": {"name": "Seoul Economic Daily: tanque K2", "year": 2026,
                "url": "https://en.sedaily.com/politics/2026/04/02/k2-tank-eyes-new-export-markets-at-half-the-price-of-us",
                "license": "según prensa"},
    "prod-altay": {"name": "Defence Security Asia: tanque Altay (96 al año)", "year": 2025,
                   "url": "https://defencesecurityasia.com/en/turkey-altay-main-battle-tank-serial-production-96-annually/",
                   "license": "según prensa"},
    "prod-rus-shells": {"name": "Euromaidan Press: obuses rusos según la inteligencia estonia", "year": 2025,
                        "url": "https://euromaidanpress.com/2026/02/11/russian-shell-production-reaches-7-million-annually-17-times-pre-invasion-levels-estonian-intelligence/",
                        "license": "según prensa"},
    "prod-us-shells": {"name": "Envanter: obuses de 155 mm de EE. UU. (36.000 al mes)", "year": 2026,
                       "url": "https://envantermedya.com/en/en-155mm-shell-consumption-rate/", "license": "según prensa"},
    "prod-prk-shells": {"name": "Kyiv Post: obuses norcoreanos según la inteligencia ucraniana", "year": 2026,
                        "url": "https://www.kyivpost.com/post/79862", "license": "según prensa"},
}


def rate(per_year, src, year, note, press=False, wartime=False, capacity=False, src2=None):
    entry = {"perYear": per_year, "src": src, "year": year, "press": press, "wartime": wartime,
             "capacity": capacity, "note": note}
    if src2:
        entry["src2"] = src2
    return entry


PUBLISHED = {
    "CHN": {"aircraft": rate(200, "prod-j20", 2025, "Mínimos publicados por modelo: J-20 100, J-16 80, J-15 20, J-10 0",
                             press=True, src2="prod-rusi")},
    "USA": {
        "aircraft": rate(156, "prod-f35", 2024, "Capacidad del F-35, con las plantas de Italia y Japón; "
                         "no cuenta otras líneas de cazas", capacity=True),
        "tanks": rate(109, "prod-abrams", 2023, "Ritmo anual de Abrams; la planta admite hasta 35 al mes"),
        "shells": rate(432_000, "prod-us-shells", 2026, "Solo 155 mm: 36.000 al mes", press=True),
    },
    "RUS": {
        "aircraft": rate(55, "prod-rus-air", 2025, "Incluye la exportación; solo para Rusia fueron unos 33",
                         press=True, wartime=True),
        "tanks": rate(250, "prod-t90", 2025, "T-90M nuevos; otras fuentes dan entre 150 y 300", press=True, wartime=True),
        "shells": rate(3_400_000, "prod-rus-shells", 2025, "Obuses de 122, 152 y 203 mm", press=True, wartime=True),
    },
    "PRK": {"shells": rate(1_000_000, "prod-prk-shells", 2026, "Mínimo del rango publicado, de 1 a 2 millones",
                           press=True, wartime=True)},
    "FRA": {"aircraft": rate(26, "prod-rafale", 2025, "Rafale entregados, 15 de ellos para exportación", press=True)},
    "IND": {"aircraft": rate(16, "prod-tejas", 2024, "Capacidad declarada de Tejas", capacity=True)},
    "PAK": {"aircraft": rate(16, "prod-jf17", 2016, "JF-17 entregados al año; la planta admite 25")},
    "KOR": {"tanks": rate(100, "prod-k2", 2026, "Ritmo actual del K2; capacidad de 120 a 200", press=True)},
    "TUR": {"tanks": rate(96, "prod-altay", 2025, "Capacidad de la línea del Altay", press=True, capacity=True)},
}

# Percent of the gross tonnage of merchant ships delivered in the world in 2024.
YARDS = {
    "yards": {"CHN": 54.6, "KOR": 28.0, "JPN": 12.6, "USA": 0.04},
    "yards-small": {"VNM": 1.01, "PHL": 0.93, "ITA": 0.64, "DEU": 0.26, "TUR": 0.12, "IND": 0.06, "NOR": 0.04},
    "yards-sgp": {"SGP": 0.22},
}

# Countries with a production line of their own, with the article about it.
MAKES = {
    "tanks": {
        "USA": ("M1 Abrams", "M1_Abrams"), "CHN": ("Type 99 y VT-4", "Type_99_tank"), "RUS": ("T-90", "T-90"),
        "DEU": ("Leopard 2", "Leopard_2"), "KOR": ("K2", "K2_Black_Panther"), "TUR": ("Altay", "Altay_(tank)"),
        "IND": ("T-90S y Arjun", "Arjun_(tank)"), "PAK": ("Al-Khalid", "Al-Khalid_tank"),
        "IRN": ("Karrar", "Karrar_(tank)"), "ISR": ("Merkava", "Merkava"), "JPN": ("Type 10", "Type_10_tank"),
        "PRK": ("Chonma", "Chonma-ho"),
    },
    "aircraft": {
        "USA": ("F-35", "Lockheed_Martin_F-35_Lightning_II"), "CHN": ("J-20 y J-16", "Chengdu_J-20"),
        "RUS": ("Su-34, Su-35 y Su-57", "Sukhoi_Su-34"), "FRA": ("Rafale", "Dassault_Rafale"),
        "GBR": ("Eurofighter", "Eurofighter_Typhoon"), "DEU": ("Eurofighter", "Eurofighter_Typhoon"),
        "ITA": ("Eurofighter y F-35", "Eurofighter_Typhoon"), "ESP": ("Eurofighter", "Eurofighter_Typhoon"),
        "SWE": ("Gripen", "Saab_JAS_39_Gripen"), "IND": ("Tejas", "HAL_Tejas"),
        "PAK": ("JF-17", "CAC/PAC_JF-17_Thunder"), "KOR": ("KF-21 y FA-50", "KAI_KF-21_Boramae"),
        "JPN": ("F-35 (montaje)", "Lockheed_Martin_F-35_Lightning_II"), "BRA": ("Gripen (montaje)", "Saab_JAS_39_Gripen"),
    },
}


def manufacturing(raw, countries, rows):
    with open(os.path.join(raw, "wb_manuf.json"), encoding="utf-8") as handle:
        _, listed = json.load(handle)
    for item in listed:
        cid = item["countryiso3code"]
        if cid in countries.rows and item["value"]:
            rows.setdefault(cid, {}).update(mva=round(item["value"]), mvaYear=int(item["date"]), mvaSrc="wb-mva")


def steel(raw, countries, rows):
    grid = expand_table(soup(raw, "steel").select("table.wikitable")[0])
    column = grid[0].index("2025")
    for row in grid[1:]:
        cid = countries.find(row[0])
        try:
            value = float(row[column].replace(",", ""))
        except ValueError:
            continue
        if cid:
            rows.setdefault(cid, {}).update(steel=value, steelSrc="worldsteel")


def arms_sales(raw, countries, rows):
    """Arms revenue of the companies of each country among SIPRI's Top 100 (US$ millions)."""
    book = openpyxl.load_workbook(os.path.join(raw, "sipri_top100.xlsx"), read_only=True, data_only=True)
    totals = {}
    header = None
    for row in book["2025"].iter_rows(values_only=True):
        if header is None:
            if row and row[0] and str(row[0]).startswith("Rank"):
                header = row
                country = next(i for i, c in enumerate(header) if str(c).startswith("Country"))
                revenue = next(i for i, c in enumerate(header) if str(c).startswith("Arms revenues (2025)"))
            continue
        if not isinstance(row[0], (int, str)) or not row[country] or not isinstance(row[revenue], (int, float)):
            continue
        cid = countries.find(str(row[country]))
        if cid:
            total, count = totals.get(cid, (0, 0))
            totals[cid] = (total + row[revenue], count + 1)
    for cid, (total, count) in totals.items():
        rows.setdefault(cid, {}).update(armsRevenue=round(total), armsCompanies=count, armsSrc="sipri-top100")


def undated_note(undated):
    names = {"destroyers": "destructores", "frigates": "fragatas", "subsNuclear": "submarinos nucleares"}
    *others, last = [f"{n} {names[kind]}" for kind, n in undated.items()]
    return (f"Es un mínimo: la fuente da por activos otros {sum(undated.values())} sin fecha de entrada "
            f"({', '.join(others)} y {last}) y no detalla los submarinos convencionales")


def ships(raw, rows):
    titles = {cid: key for key, cid in LISTS.items()}
    pages = {"USA": "List_of_current_ships_of_the_United_States_Navy", "RUS": "List_of_active_Russian_Navy_ships",
             "JPN": "List_of_active_Japan_Maritime_Self-Defense_Force_ships", "IND": "List_of_active_Indian_Navy_ships",
             "KOR": "List_of_active_Republic_of_Korea_Navy_ships", "GBR": "List_of_active_Royal_Navy_ships",
             "FRA": "List_of_active_French_Navy_ships", "ITA": "List_of_active_Italian_Navy_ships",
             "DEU": "List_of_active_German_Navy_ships", "ESP": "List_of_active_Spanish_Navy_ships",
             "CHN": "List_of_active_People%27s_Liberation_Army_Navy_ships"}
    assert set(titles) | {"CHN"} == set(pages) and CHINA_CLASSES
    navies, undated = load_ships(raw)
    for cid, counts in navies.items():
        source = f"fleet-{cid}"
        SOURCES[source] = {"name": f"Wikipedia: buques en servicio, altas de 2021 a 2025 ({cid})", "year": 2026,
                           "url": WIKI + pages[cid]}
        rows.setdefault(cid, {}).update(ships=counts, shipsSrc=source)
    rows["CHN"]["shipsNote"] = undated_note(undated)


def build(raw, countries):
    rows = {}
    manufacturing(raw, countries, rows)
    steel(raw, countries, rows)
    arms_sales(raw, countries, rows)
    ships(raw, rows)
    for kind, listed in MAKES.items():
        for cid, (model, article) in listed.items():
            rows.setdefault(cid, {}).setdefault("makes", {})[kind] = {"model": model, "url": WIKI + article}
    for source, listed in YARDS.items():
        for cid, share in listed.items():
            rows.setdefault(cid, {}).update(yards=share, yardsSrc=source)
    for cid, figures in PUBLISHED.items():
        rows.setdefault(cid, {}).update(figures)
    return {cid: rows[cid] for cid in sorted(rows)}


def write(rows):
    with open(os.path.join(OUT, "industry.json"), "w", encoding="utf-8") as handle:
        handle.write("{\n" + ",\n".join(
            f"{json.dumps(cid)}:{json.dumps(row, ensure_ascii=False, separators=(',', ':'))}"
            for cid, row in rows.items()) + "\n}\n")


def main(raw):
    from build_data import Countries

    write(build(raw, Countries(raw)))
    path = os.path.join(OUT, "sources.json")
    with open(path, encoding="utf-8") as handle:
        sources = json.load(handle)
    sources.update(SOURCES)
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(sources, handle, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main(sys.argv[1])
