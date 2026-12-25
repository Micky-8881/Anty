"""Command posts: where each armed force is directed from.

Usage: python3 tools/posts.py RAW_DIR
The table is written by hand from the seat ("garrison" or "headquarters") that
the Wikipedia article of each command gives; the coordinates are those of the
article of the place. A country without a row is directed from its capital.
"""
import io
import json
import os
import struct
import sys
import zipfile

OUT = os.path.join(os.path.dirname(__file__), "..", "app", "data")
WIKI = "https://en.wikipedia.org/wiki/"
SOURCES = {
    "posts": {"name": "Wikipedia: sede de cada mando (una página por cuartel) y coordenadas del lugar", "year": 2026,
              "url": "https://en.wikipedia.org/wiki/Category:Military_headquarters"},
    "ne-places": {"name": "Natural Earth: capitales", "year": 2022,
                  "url": "https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/",
                  "license": "dominio público"},
}

# branch, name, place, article of the command, article of the place, host when it is abroad
POSTS = {
    "USA": [
        ("chief", "El Pentágono", "Arlington, Virginia", "The Pentagon", "The Pentagon"),
        ("chief", "Mando del Indo-Pacífico", "Camp Smith, Hawái", "United States Indo-Pacific Command", "Camp H. M. Smith"),
        ("chief", "Mando Europeo", "Stuttgart, Alemania", "United States European Command", "Patch Barracks", "DEU"),
        ("chief", "Mando Central", "base MacDill, Florida", "United States Central Command", "MacDill Air Force Base"),
        ("air", "Mando de Combate Aéreo", "base Langley, Virginia", "Air Combat Command", "Langley Air Force Base"),
        ("air", "Fuerzas Aéreas del Pacífico", "base Hickam, Hawái", "Pacific Air Forces", "Pearl Harbor"),
        ("air", "Fuerzas Aéreas en Europa y África", "Ramstein, Alemania",
         "United States Air Forces in Europe – Air Forces Africa", "Ramstein Air Base", "DEU"),
        ("sea", "Mando de Fuerzas de la Flota", "Norfolk, Virginia", "United States Fleet Forces Command", "Naval Station Norfolk"),
        ("sea", "Flota del Pacífico", "Pearl Harbor, Hawái", "United States Pacific Fleet", "Pearl Harbor"),
        ("sea", "Fuerzas Navales en Europa y África", "Nápoles, Italia",
         "United States Naval Forces Europe and Africa", "Naval Support Activity Naples", "ITA"),
        ("sea", "Fuerzas Navales del Mando Central", "Manama, Baréin",
         "United States Naval Forces Central Command", "Juffair", "BHR"),
        ("sea", "7.ª Flota", "Yokosuka, Japón", "United States Seventh Fleet", "United States Fleet Activities Yokosuka", "JPN"),
        ("land", "Mando de Fuerzas del Ejército", "Fort Bragg, Carolina del Norte", "United States Army Forces Command", "Fort Bragg"),
        ("land", "Ejército del Pacífico", "Fort Shafter, Hawái", "United States Army Pacific", "Fort Shafter"),
        ("land", "Ejército en Europa y África", "Wiesbaden, Alemania",
         "United States Army Europe and Africa", "Wiesbaden", "DEU"),
    ],
    "CHN": [
        ("chief", "Comisión Militar Central", "Pekín", "Central Military Commission (China)", "August 1st Building"),
        ("chief", "Teatro de Operaciones Oriental", "Nankín", "Eastern Theater Command", "Nanjing"),
        ("chief", "Teatro de Operaciones Meridional", "Cantón", "Southern Theater Command", "Guangzhou"),
        ("chief", "Teatro de Operaciones Occidental", "Chengdu", "Western Theater Command", "Chengdu"),
        ("chief", "Teatro de Operaciones Septentrional", "Shenyang", "Northern Theater Command", "Shenyang"),
        ("air", "Fuerza Aérea del Teatro Oriental", "Nankín", "Eastern Theater Command Air Force", "Nanjing"),
        ("air", "Fuerza Aérea del Teatro Meridional", "Cantón", "Southern Theater Command Air Force", "Guangzhou"),
        ("air", "Fuerza Aérea del Teatro Occidental", "Chengdu", "Western Theater Command Air Force", "Chengdu"),
        ("air", "Fuerza Aérea del Teatro Septentrional", "Shenyang", "Northern Theater Command Air Force", "Shenyang"),
        ("air", "Fuerza Aérea del Teatro Central", "Pekín", "Central Theater Command Air Force", "Beijing"),
        ("sea", "Flota del Mar Oriental", "Ningbo", "East Sea Fleet", "Ningbo"),
        ("sea", "Flota del Mar Meridional", "Zhanjiang", "South Sea Fleet", "Zhanjiang"),
        ("sea", "Flota del Mar Septentrional", "Qingdao", "North Sea Fleet", "Qingdao"),
        ("land", "Ejército del Teatro Oriental", "Fuzhou", "Eastern Theater Command Ground Force", "Fuzhou"),
        ("land", "Ejército del Teatro Meridional", "Nanning", "Southern Theater Command Ground Force", "Nanning"),
        ("land", "Ejército del Teatro Occidental", "Lanzhou", "Western Theater Command Ground Force", "Lanzhou"),
        ("land", "Ejército del Teatro Septentrional", "Jinan", "Northern Theater Command Ground Force", "Jinan"),
        ("land", "Ejército del Teatro Central", "Shijiazhuang", "Central Theater Command Ground Force", "Shijiazhuang"),
    ],
    "RUS": [
        ("chief", "Centro Nacional de Gestión de la Defensa", "Moscú",
         "National Defense Management Center", "National Defense Management Center"),
        ("air", "Fuerzas Aeroespaciales", "Moscú", "Russian Aerospace Forces", "Moscow"),
        ("air", "4.º Ejército Aéreo", "Rostov del Don", "4th Air and Air Defence Forces Army", "Rostov-on-Don"),
        ("air", "6.º Ejército Aéreo", "San Petersburgo", "6th Air and Air Defence Forces Army", "Saint Petersburg"),
        ("air", "11.º Ejército Aéreo", "Jabárovsk", "11th Air and Air Defence Forces Army", "Khabarovsk"),
        ("air", "14.º Ejército Aéreo", "Ekaterimburgo", "14th Air and Air Defence Forces Army", "Yekaterinburg"),
        ("sea", "Estado Mayor de la Armada", "San Petersburgo", "Russian Navy", "Admiralty building, Saint Petersburg"),
        ("sea", "Flota del Norte", "Severomorsk", "Northern Fleet", "Severomorsk"),
        ("sea", "Flota del Báltico", "Kaliningrado", "Baltic Fleet", "Kaliningrad"),
        ("sea", "Flota del Pacífico", "Fokino", "Pacific Fleet (Russia)", "Fokino, Primorsky Krai"),
        ("sea", "Flota del Mar Negro", "Sebastopol, Crimea ocupada", "Black Sea Fleet", "Sevastopol"),
        ("land", "Distrito Militar de Moscú", "Moscú", "Moscow Military District", "Moscow"),
        ("land", "Distrito Militar de Leningrado", "San Petersburgo", "Leningrad Military District", "Saint Petersburg"),
        ("land", "Distrito Militar del Sur", "Rostov del Don", "Southern Military District", "Rostov-on-Don"),
        ("land", "Distrito Militar Central", "Ekaterimburgo", "Central Military District", "Yekaterinburg"),
        ("land", "Distrito Militar del Este", "Jabárovsk", "Eastern Military District", "Khabarovsk"),
    ],
    "JPN": [
        ("chief", "Ministerio de Defensa", "Ichigaya, Tokio", "Ministry of Defense (Japan)", "Ministry of Defense (Japan)"),
        ("air", "Mando de Defensa Aérea", "base Yokota", "Yokota Air Base", "Yokota Air Base"),
        ("sea", "Flota de Autodefensa", "Yokosuka", "Self Defense Fleet", "United States Fleet Activities Yokosuka"),
        ("land", "Ejército del Este", "Camp Asaka, Tokio", "Camp Asaka", "Camp Asaka"),
    ],
    "KOR": [
        ("chief", "Estado Mayor Conjunto", "Yongsan, Seúl", "Joint Chiefs of Staff (South Korea)", "Yongsan District"),
        ("air", "Cuartel de la Fuerza Aérea", "Gyeryong", "Republic of Korea Air Force", "Gyeryong"),
        ("sea", "Cuartel de la Armada", "Gyeryong", "Republic of Korea Navy", "Gyeryong"),
        ("land", "Mando de Operaciones Terrestres", "Yongin", "Republic of Korea Army Ground Operations Command", "Yongin"),
    ],
    "PRK": [
        ("chief", "Ministerio de Defensa Nacional", "Pionyang",
         "Ministry of National Defence (North Korea)", "Ministry of National Defence (North Korea)"),
        ("air", "Cuartel de la Fuerza Aérea", "Pionyang", "Korean People's Army Air Force", "Pyongyang"),
    ],
    "IND": [
        ("chief", "Ministerio de Defensa", "Nueva Delhi", "Secretariat Building, New Delhi", "Secretariat Building, New Delhi"),
        ("air", "Mando Aéreo Occidental", "Nueva Delhi", "Western Air Command (India)", "New Delhi"),
        ("air", "Mando Aéreo Suroccidental", "Gandhinagar", "South Western Air Command", "Gandhinagar"),
        ("air", "Mando Aéreo Oriental", "Shillong", "Eastern Air Command (India)", "Shillong"),
        ("air", "Mando Aéreo Central", "Prayagraj", "Central Air Command (India)", "Prayagraj"),
        ("air", "Mando Aéreo del Sur", "Thiruvananthapuram", "Southern Air Command (India)", "Thiruvananthapuram"),
        ("sea", "Mando Naval Occidental", "Bombay", "Western Naval Command", "Mumbai"),
        ("sea", "Mando Naval Oriental", "Visakhapatnam", "Eastern Naval Command", "Visakhapatnam"),
        ("sea", "Mando Naval del Sur", "Kochi", "Southern Naval Command", "Kochi"),
        ("land", "Mando del Norte", "Udhampur", "Northern Command (India)", "Udhampur"),
        ("land", "Mando Occidental", "Chandimandir", "Western Command (India)", "Chandimandir Cantonment"),
        ("land", "Mando Oriental", "Calcuta", "Eastern Command (India)", "Kolkata"),
        ("land", "Mando Suroccidental", "Jaipur", "South Western Command (India)", "Jaipur"),
        ("land", "Mando del Sur", "Pune", "Southern Command (India)", "Pune"),
        ("land", "Mando Central", "Lucknow", "Central Command (India)", "Lucknow"),
    ],
    "PAK": [
        ("chief", "Cuartel General Conjunto", "Rawalpindi", "Joint Staff Headquarters (Pakistan)", "Joint Staff Headquarters (Pakistan)"),
        ("air", "Cuartel de la Fuerza Aérea", "Islamabad", "Air Headquarters (Pakistan)", "Air Headquarters (Pakistan)"),
        ("sea", "Cuartel de la Armada", "Islamabad", "Pakistan Navy", "Islamabad"),
        ("land", "Cuartel General del Ejército", "Rawalpindi",
         "General Headquarters (Pakistan Army)", "General Headquarters (Pakistan Army)"),
    ],
    "GBR": [
        ("chief", "Cuartel General Conjunto Permanente", "Northwood", "Permanent Joint Headquarters", "Permanent Joint Headquarters"),
        ("air", "Mando Aéreo y Espacial", "High Wycombe", "RAF Air and Space Command", "RAF High Wycombe"),
        ("sea", "Mando de la Armada", "Whale Island, Portsmouth",
         "HMS Excellent (shore establishment)", "HMS Excellent (shore establishment)"),
        ("land", "Cuartel del Ejército", "Andover", "Army Headquarters (United Kingdom)", "Army Headquarters (United Kingdom)"),
    ],
    "FRA": [
        ("chief", "Hexágono de Balard", "París", "Hexagone Balard", "15th arrondissement of Paris"),
        ("air", "Cuartel del Ejército del Aire", "París", "French Air and Space Force", "15th arrondissement of Paris"),
        ("sea", "Fuerza de Acción Naval", "Tolón", "Naval Action Force", "Toulon"),
        ("land", "Mando de Fuerzas Terrestres", "Lille", "Commandement des Forces Terrestres", "Lille"),
    ],
    "DEU": [
        ("chief", "Mando Operativo", "Berlín", "Bundeswehr Operational Command", "Julius Leber Barracks"),
        ("air", "Cuartel de la Fuerza Aérea", "Gatow, Berlín", "German Air and Space Force", "Gatow"),
        ("sea", "Mando de la Armada", "Rostock", "Navy Command (Germany)", "Rostock"),
        ("land", "Mando del Ejército", "Strausberg", "Army Command (Germany)", "Army Command (Germany)"),
    ],
    "ITA": [("land", "Cuartel del Ejército", "Roma", "Italian Army", "Rome")],
    "ESP": [
        ("chief", "Estado Mayor de la Defensa", "Madrid", "Defence Staff (Spain)", "Madrid"),
        ("air", "Cuartel General del Aire y del Espacio", "Madrid", "Spanish Air and Space Force", "Madrid"),
        ("sea", "Cuartel General de la Armada", "Madrid", "Spanish Navy", "Madrid"),
        ("land", "Palacio de Buenavista", "Madrid", "Spanish Army", "Plaza de Cibeles"),
    ],
    "TUR": [
        ("chief", "Estado Mayor General", "Ankara", "General Staff of the Turkish Armed Forces", "Ankara"),
        ("air", "Cuartel de la Fuerza Aérea", "Ankara", "Turkish Air Force", "Ankara"),
        ("sea", "Cuartel de la Armada", "Ankara", "Turkish Naval Forces", "Ankara"),
        ("land", "1.er Ejército", "Estambul", "First Army (Turkey)", "Selimiye Barracks"),
        ("land", "2.º Ejército", "Malatya", "Second Army (Turkey)", "Malatya"),
        ("land", "3.er Ejército", "Erzincan", "Third Army (Turkey)", "Erzincan"),
        ("land", "Ejército del Egeo", "Esmirna", "Aegean Army", "İzmir"),
    ],
    "ISR": [
        ("chief", "HaKirya", "Tel Aviv", "HaKirya", "HaKirya"),
        ("air", "Cuartel de la Fuerza Aérea", "Tel Aviv", "Israeli Air Force", "HaKirya"),
        ("sea", "Cuartel de la Marina", "Tel Aviv", "Israeli Navy", "HaKirya"),
        ("land", "Mando Norte", "Safed", "Northern Command (Israel)", "Safed"),
        ("land", "Mando Sur", "Beerseba", "Southern Command (Israel)", "Beersheba"),
    ],
    "IRN": [
        ("chief", "Cuartel Central Jatam al-Anbiya", "Teherán",
         "Khatam al-Anbiya Central Headquarters", "Khatam al-Anbiya Central Headquarters"),
        ("air", "Cuartel de la Fuerza Aérea", "Teherán", "Islamic Republic of Iran Air Force", "Tehran"),
        ("sea", "Cuartel de la Armada", "Bandar Abbás", "Islamic Republic of Iran Navy", "Bandar Abbas"),
        ("land", "Cuartel de las Fuerzas Terrestres", "Teherán", "Islamic Republic of Iran Ground Forces", "Tehran"),
    ],
    "SAU": [
        ("chief", "Ministerio de Defensa", "Riad", "Ministry of Defense (Saudi Arabia)", "Riyadh"),
        ("sea", "Cuartel de la Armada", "Riad", "Royal Saudi Naval Forces", "Riyadh"),
        ("land", "Cuartel del Ejército", "Riad", "Saudi Arabian Army", "Riyadh"),
    ],
    "EGY": [
        ("chief", "Mando Estratégico del Estado (Octógono)", "Nueva Capital Administrativa",
         "State Strategic Command Center", "State Strategic Command Center"),
        ("air", "Cuartel de la Fuerza Aérea", "Heliópolis, El Cairo", "Egyptian Air Force", "Heliopolis, Cairo"),
        ("sea", "Cuartel de la Armada", "Alejandría", "Egyptian Navy", "Alexandria"),
        ("land", "Cuartel del Ejército", "Heliópolis, El Cairo", "Egyptian Army", "Heliopolis, Cairo"),
    ],
    "BRA": [
        ("chief", "Ministerio de Defensa", "Brasilia", "Brazilian Armed Forces", "Brasília"),
        ("air", "Cuartel de la Fuerza Aérea", "Brasilia", "Brazilian Air Force", "Brasília"),
        ("sea", "Cuartel de la Marina", "Brasilia", "Brazilian Navy", "Brasília"),
        ("land", "Cuartel General del Ejército", "Brasilia", "Brazilian Army", "Brasília"),
    ],
    "ARG": [("sea", "Cuartel de la Armada", "Puerto Belgrano", "Argentine Navy", "Puerto Belgrano Naval Base")],
    "CHL": [
        ("air", "Edificio Delphos", "Cerrillos, Santiago", "Chilean Air Force", "Cerrillos, Chile"),
        ("sea", "Edificio Armada de Chile", "Valparaíso", "Chilean Navy", "Edificio Armada de Chile"),
        ("land", "Edificio Ejército Bicentenario", "Santiago", "Chilean Army", "Santiago"),
    ],
    "PER": [
        ("chief", "Mando de las Fuerzas Armadas", "Lima", "Peruvian Armed Forces", "Lima"),
        ("sea", "Cuartel de la Marina", "Callao", "Peruvian Navy", "Callao"),
    ],
    "COL": [("chief", "Ministerio de Defensa Nacional", "Bogotá", "Military Forces of Colombia", "Bogotá")],
    "MEX": [("chief", "Secretaría de la Defensa Nacional", "Ciudad de México",
             "Secretariat of National Defense", "Secretariat of National Defense")],
    "UKR": [
        ("chief", "Estado Mayor General", "Kiev", "General Staff of the Armed Forces of Ukraine", "Kyiv"),
        ("air", "Cuartel de la Fuerza Aérea", "Vínnytsia", "Ukrainian Air Force", "Vinnytsia"),
        ("sea", "Cuartel de la Armada", "Odesa", "Ukrainian Navy", "Odesa"),
        ("land", "Cuartel de las Fuerzas Terrestres", "Kiev", "Ukrainian Ground Forces", "Kyiv"),
    ],
    "POL": [
        ("sea", "Cuartel de la Armada", "Gdynia", "Polish Navy", "Gdynia"),
        ("land", "Cuartel de las Fuerzas Terrestres", "Varsovia", "Polish Land Forces", "Warsaw"),
    ],
    "TWN": [
        ("chief", "Ministerio de Defensa Nacional", "Taipéi", "Ministry of National Defense (Taiwan)", "Zhongshan District, Taipei"),
        ("air", "Mando de la Fuerza Aérea", "Taipéi", "Republic of China Air Force", "Zhongshan District, Taipei"),
        ("land", "Mando del Ejército", "Longtan, Taoyuan", "Republic of China Army", "Longtan District, Taoyuan"),
    ],
    "AUS": [
        ("chief", "Oficinas de Russell", "Canberra", "Russell Offices", "Russell Offices"),
        ("sea", "Mando de la Flota", "Sídney", "Fleet Command (Australia)", "HMAS Kuttabul (naval base)"),
        ("land", "Mando de Fuerzas", "Sídney", "Forces Command (Australia)", "Victoria Barracks, Sydney"),
    ],
    "CAN": [
        ("chief", "Cuartel General de la Defensa Nacional", "Ottawa",
         "National Defence Headquarters (Canada)", "National Defence Headquarters (Canada)"),
        ("air", "1.ª División Aérea", "Winnipeg", "1 Canadian Air Division", "CFB Winnipeg"),
        ("sea", "Fuerzas Marítimas del Atlántico", "Halifax", "Maritime Forces Atlantic", "CFB Halifax"),
        ("sea", "Fuerzas Marítimas del Pacífico", "Esquimalt", "Maritime Forces Pacific", "CFB Esquimalt"),
        ("land", "Cuartel del Ejército", "Ottawa", "Canadian Army", "Ottawa"),
    ],
    "IDN": [
        ("chief", "Cuartel de las Fuerzas Armadas", "Cilangkap, Yakarta", "Indonesian National Armed Forces", "Cipayung, East Jakarta"),
        ("air", "Cuartel de la Fuerza Aérea", "Cilangkap, Yakarta", "Indonesian Air Force", "Cipayung, East Jakarta"),
        ("sea", "Cuartel de la Armada", "Cilangkap, Yakarta", "Indonesian Navy", "Cipayung, East Jakarta"),
        ("land", "Cuartel del Ejército", "Gambir, Yakarta", "Indonesian Army", "Gambir, Jakarta"),
    ],
    "VNM": [
        ("chief", "Ministerio de Defensa Nacional", "Hanói", "Ministry of National Defence (Vietnam)", "Hanoi"),
        ("air", "Mando de Defensa Aérea y Fuerza Aérea", "Hanói", "Vietnam Air Defence - Air Force", "Hanoi"),
        ("sea", "Mando de la Marina", "Haiphong", "Vietnam People's Navy", "Haiphong"),
    ],
}
# Countries that Natural Earth codes in another way.
CODES = {"KOS": "UNK", "SDS": "SSD", "PSX": "PSE"}
# Where it marks several capitals, or an old one: the official seat, by its name there.
SEATS = {"ZAF": "Pretoria", "BDI": "Gitega", "BEN": "Porto-Novo", "BOL": "La Paz", "CIV": "Yamoussoukro",
         "TZA": "Dodoma", "MMR": "Naypyidaw", "PSE": "Ramallah", "LKA": "Sri Jayawardenepura Kotte"}
RENAMED = {"KAZ": "Astaná", "BDI": "Gitega", "NRU": "Yaren", "BEN": "Porto-Novo", "MUS": "Port-Louis"}


def place_titles():
    """Articles whose coordinates the table needs (downloaded by fetch.py)."""
    return sorted({row[4] for rows in POSTS.values() for row in rows})


def read_dbf(data):
    """Rows of a dBase table as dictionaries of text."""
    count, start, size = struct.unpack("<IHH", data[4:12])
    fields, position = [], 32
    while data[position] != 13:
        name = data[position:position + 11].split(b"\0")[0].decode()
        fields.append((name.lower(), data[position + 16]))
        position += 32
    for i in range(count):
        record, offset, row = data[start + i * size:start + (i + 1) * size], 1, {}
        for name, length in fields:
            row[name] = record[offset:offset + length].decode("utf-8", "replace").strip().strip("\0")
            offset += length
        yield row


def capitals(raw):
    """{country: (name in Spanish, latitude, longitude)}."""
    with zipfile.ZipFile(os.path.join(raw, "ne_places.zip")) as archive:
        table = next(name for name in archive.namelist() if name.endswith(".dbf"))
        rows = list(read_dbf(archive.read(table)))
    found = {}
    for row in rows:
        cid = CODES.get(row["adm0_a3"], row["adm0_a3"])
        if row["name"] == SEATS[cid] if cid in SEATS else row["featurecla"] == "Admin-0 capital":
            name = RENAMED.get(cid) or row["name_es"] or row["name"]
            assert cid not in found, f"{cid} has several capitals: {found.get(cid)}, {name}"
            found[cid] = (name, round(float(row["latitude"]), 3), round(float(row["longitude"]), 3))
    return found


def build(raw, countries):
    """{country: posts}; `countries` gives the coordinates used when no capital is known."""
    with open(os.path.join(raw, "places.json"), encoding="utf-8") as handle:
        places = json.load(handle)
    seats = capitals(raw)
    posts = {}
    for cid, record in countries.items():
        rows = []
        for branch, name, place, command, article, *host in POSTS.get(cid, []):
            lat, lng = places[article]
            rows.append({"branch": branch, "name": name, "place": place, "lat": round(lat, 3), "lng": round(lng, 3),
                         **({"host": host[0]} if host else {}), "url": WIKI + command.replace(" ", "_")})
        if not any(row["branch"] == "chief" for row in rows):
            name, lat, lng = seats.get(cid) or (RENAMED.get(cid, record["name"]), record["lat"], record["lng"])
            rows.insert(0, {"branch": "chief", "name": "Mando en la capital", "place": name, "lat": lat, "lng": lng,
                            "capital": True})
        posts[cid] = rows
    return posts


def main(raw):
    with open(os.path.join(OUT, "countries.json"), encoding="utf-8") as handle:
        countries = {row["id"]: row for row in json.load(handle)}
    posts = build(raw, countries)
    with io.open(os.path.join(OUT, "posts.json"), "w", encoding="utf-8") as handle:
        handle.write("{\n" + ",\n".join(
            f"{json.dumps(cid)}:{json.dumps(rows, ensure_ascii=False, separators=(',', ':'))}"
            for cid, rows in sorted(posts.items())) + "\n}\n")
    path = os.path.join(OUT, "sources.json")
    with open(path, encoding="utf-8") as handle:
        sources = json.load(handle)
    sources.update(SOURCES)
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(sources, handle, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main(sys.argv[1])
