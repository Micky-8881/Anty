"""Write app/data/treaties.json. Each entry was checked against its article
(status as of 25 December 2026); the url is where it can be read.

Usage: python3 tools/build_treaties.py
"""
import json
import os

OUT = os.path.join(os.path.dirname(__file__), "..", "app", "data", "treaties.json")
WIKI = "https://en.wikipedia.org/wiki/"

NATO = ("ALB BEL BGR CAN HRV CZE DNK EST FIN FRA DEU GRC HUN ISL ITA LVA LTU LUX MNE NLD MKD NOR "
        "POL PRT ROU SVK SVN ESP SWE TUR GBR USA").split()
EU = ("AUT BEL BGR HRV CYP CZE DNK EST FIN FRA DEU GRC HUN IRL ITA LVA LTU LUX MLT NLD POL PRT ROU "
      "SVK SVN ESP SWE").split()
NEUTRAL = ["AUT", "IRL", "MLT"]
RIO = "ARG BHS BRA CHL COL CRI DOM SLV GTM HTI HND PAN PRY PER TTO USA URY VEN".split()


def treaty(tid, name, year, level, page, note="", members=None, protects=None, guarantors=None, pacific=False):
    entry = {"id": tid, "name": name, "year": year, "level": level,
             "protects": members or protects, "guarantors": members or guarantors,
             "url": WIKI + page, "note": note}
    if pacific:
        entry["pacific"] = True  # covers the United States only in the Pacific
    return entry


TREATIES = [
    treaty("nato", "OTAN (Tratado del Atlántico Norte, art. 5)", 1949, "defense", "North_Atlantic_Treaty",
           "EE. UU. sigue siendo miembro, pero en diciembre de 2026 su presidente no confirmó con claridad el art. 5.",
           members=NATO),
    treaty("us-japan", "Tratado de Seguridad EE. UU.–Japón (art. 5)", 1960, "defense",
           "Treaty_of_Mutual_Cooperation_and_Security_Between_the_United_States_and_Japan",
           "Cubre los territorios que administra Japón.", protects=["JPN"], guarantors=["USA"]),
    treaty("us-rok", "Tratado de Defensa Mutua EE. UU.–Corea del Sur (art. 3)", 1953, "defense",
           "Mutual_Defense_Treaty_(United_States%E2%80%93South_Korea)", "Área del Pacífico.",
           members=["USA", "KOR"], pacific=True),
    treaty("us-phl", "Tratado de Defensa Mutua EE. UU.–Filipinas (art. 4)", 1951, "defense",
           "Mutual_Defense_Treaty_(United_States%E2%80%93Philippines)",
           "Área del Pacífico, incluido el mar de China Meridional.", members=["USA", "PHL"], pacific=True),
    treaty("anzus", "ANZUS (Australia–EE. UU.)", 1951, "defense", "ANZUS", "Área del Pacífico.",
           members=["USA", "AUS"], pacific=True),
    treaty("anzac", "ANZUS (Australia–Nueva Zelanda)", 1951, "defense", "ANZUS", members=["AUS", "NZL"]),
    treaty("us-nz", "ANZUS: EE. UU. y Nueva Zelanda (suspendido en 1986)", 1951, "ambiguous", "ANZUS",
           "EE. UU. suspendió su obligación con Nueva Zelanda.", protects=["NZL"], guarantors=["USA"]),
    treaty("us-thai", "Pacto de Manila y comunicado Thanat–Rusk (EE. UU.–Tailandia)", 1962, "defense",
           "Thanat%E2%80%93Rusk_communiqu%C3%A9", protects=["THA"], guarantors=["USA"]),
    treaty("cofa", "Pactos de Libre Asociación (EE. UU. defiende Palaos, Micronesia y las Marshall)", 1986,
           "defense", "Compact_of_Free_Association", protects=["PLW", "FSM", "MHL"], guarantors=["USA"]),
    treaty("csto", "OTSC (Tratado de Seguridad Colectiva, art. 4)", 1992, "defense",
           "Collective_Security_Treaty_Organization",
           "Armenia está fuera de hecho: participación congelada desde 2024.",
           members=["RUS", "BLR", "KAZ", "KGZ", "TJK"]),
    treaty("rus-blr", "Tratado de garantías de seguridad Rusia–Bielorrusia", 2024, "defense", "Union_State",
           "En vigor desde marzo de 2025.", members=["RUS", "BLR"]),
    treaty("rus-prk", "Tratado de Asociación Estratégica Rusia–Corea del Norte (art. 4)", 2024, "defense",
           "North_Korea%E2%80%93Russia_relations", members=["RUS", "PRK"]),
    treaty("chn-prk", "Tratado de Amistad China–Corea del Norte (art. 2)", 1961, "defense",
           "Sino-North_Korean_Mutual_Aid_and_Cooperation_Friendship_Treaty", members=["CHN", "PRK"]),
    treaty("eu", "Cláusula de asistencia mutua de la UE (art. 42.7)", 2009, "defense",
           "Common_Security_and_Defence_Policy", protects=EU,
           guarantors=[c for c in EU if c not in NEUTRAL]),
    treaty("eu-neutral", "UE art. 42.7: ayuda no militar de los países neutrales", 2009, "partner",
           "Common_Security_and_Defence_Policy", protects=EU, guarantors=NEUTRAL),
    treaty("fra-grc", "Acuerdo de defensa Francia–Grecia (art. 2)", 2021, "defense",
           "Franco-Greek_defence_agreement", members=["FRA", "GRC"]),
    treaty("mecca", "Alianza de La Meca (Turquía, Arabia Saudita, Pakistán)", 2026, "defense",
           "Mecca_Joint_Defence_Agreement",
           "En vigor desde el 14-11-2026. Varios analistas dudan de que obligue a enviar tropas.",
           members=["TUR", "SAU", "PAK"]),
    treaty("shusha", "Declaración de Shusha (Turquía–Azerbaiyán)", 2021, "defense", "Shusha_Declaration",
           members=["TUR", "AZE"]),
    treaty("pukpuk", "Tratado Pukpuk (Australia–Papúa Nueva Guinea)", 2025, "defense", "Pukpuk_Treaty",
           "En vigor desde julio de 2026.", members=["AUS", "PNG"]),
    treaty("aus-fji", "Alianza Ocean of Peace (Australia–Fiyi), sin ratificar", 2026, "ambiguous",
           "Australia%E2%80%93Fiji_relations", "Firmada en julio de 2026; falta la ratificación.",
           members=["AUS", "FJI"]),
    treaty("taiwan", "Ley de Relaciones con Taiwán (ambigüedad estratégica)", 1979, "ambiguous",
           "Taiwan_Relations_Act",
           "Ni EE. UU. ni Japón están obligados. En 2025 Japón indicó que podría intervenir.",
           protects=["TWN"], guarantors=["USA", "JPN"]),
    treaty("israel", "Apoyo de EE. UU. a Israel (sin tratado de defensa)", 1987, "ambiguous",
           "Israel%E2%80%93United_States_relations", protects=["ISR"], guarantors=["USA"]),
    treaty("qatar", "Orden ejecutiva de EE. UU. sobre Catar", 2025, "ambiguous",
           "Qatar%E2%80%93United_States_relations", "Compromiso presidencial, sin tratado.",
           protects=["QAT"], guarantors=["USA"]),
    treaty("us-saudi", "Acuerdo Estratégico de Defensa EE. UU.–Arabia Saudita", 2025, "partner",
           "Saudi_Arabia%E2%80%93United_States_relations", "No incluye cláusula de defensa mutua.",
           protects=["SAU"], guarantors=["USA"]),
    treaty("us-gulf", "Acuerdos de cooperación de EE. UU. en el Golfo", 1991, "partner",
           "United_States_military_deployments", "Bases y cooperación, sin defensa mutua.",
           protects=["BHR", "KWT", "ARE"], guarantors=["USA"]),
    treaty("ukraine", "Acuerdos de seguridad con Ucrania (2024) y declaración de París (2026)", 2024,
           "partner", "Coalition_of_the_willing_(Russo-Ukrainian_War)",
           "Las garantías de París solo entran en vigor después de un alto el fuego.", protects=["UKR"],
           guarantors="USA GBR FRA DEU ITA CAN JPN NLD POL SWE NOR DNK FIN".split()),
    treaty("rio", "TIAR (Tratado de Río)", 1947, "partner", "Inter-American_Treaty_of_Reciprocal_Assistance",
           "Obliga a consultar; ningún país está obligado a combatir.", members=RIO),
    treaty("fpda", "Acuerdos de Defensa de las Cinco Potencias (consultas)", 1971, "partner",
           "Five_Power_Defence_Arrangements", protects=["MYS", "SGP"], guarantors=["AUS", "NZL", "GBR"]),
    treaty("rus-irn", "Asociación estratégica Rusia–Irán (sin defensa mutua)", 2025, "partner",
           "Iranian%E2%80%93Russian_Treaty_on_Comprehensive_Strategic_Partnership", members=["RUS", "IRN"]),
    treaty("rus-chn", "Tratado de buena vecindad Rusia–China (sin defensa mutua)", 2001, "partner",
           "2001_Sino-Russian_Treaty_of_Friendship", members=["RUS", "CHN"]),
]


def main():
    with open(OUT, "w", encoding="utf-8") as handle:
        handle.write("[\n" + ",\n".join(json.dumps(t, ensure_ascii=False) for t in TREATIES) + "\n]\n")


if __name__ == "__main__":
    main()
