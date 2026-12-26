"""Tests for the data tools. Run: python3 -m unittest tools/test_tools.py"""
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(__file__))

DATA = os.path.join(os.path.dirname(__file__), "..", "app", "data")


class TableTests(unittest.TestCase):
    def test_expand_table_applies_rowspan_and_colspan(self):
        from wikitable import expand_table
        html = """<table>
          <tr><th>Country</th><th>Type</th><th>Qty</th></tr>
          <tr><td rowspan="2">Japan</td><td>Type 90</td><td>300</td></tr>
          <tr><td>Type 10</td><td>100</td></tr>
          <tr><td colspan="3">Combat Aircraft</td></tr>
        </table>"""
        grid = expand_table(html)
        self.assertEqual(grid[1], ["Japan", "Type 90", "300"])
        self.assertEqual(grid[2], ["Japan", "Type 10", "100"])
        self.assertEqual(grid[3], ["Combat Aircraft"] * 3)

    def test_parse_number_reads_first_quantity_and_ignores_notes(self):
        from wikitable import parse_number
        self.assertEqual(parse_number("200+ [ 12 ]"), 200)
        self.assertEqual(parse_number("2,035,000"), 2035000)
        self.assertEqual(parse_number("1 (inactive)"), 1)
        self.assertEqual(parse_number("~140"), 140)
        self.assertIsNone(parse_number("N/A [ citation needed ]"))
        self.assertIsNone(parse_number(""))
        self.assertIsNone(parse_number("— N/a"))
        self.assertIsNone(parse_number("[ 3 ]"))


class AirForceTests(unittest.TestCase):
    def count(self, body):
        from airforces import count_aircraft
        return count_aircraft(f"<table class='wikitable'>{body}</table>")

    def test_counts_combat_section_and_attack_helicopters_only(self):
        rows = """
          <tr><th>Aircraft</th><th>Origin</th><th>Type</th><th>Variant</th><th>In service</th></tr>
          <tr><th colspan="5">Combat aircraft</th></tr>
          <tr><td>F-15</td><td>USA</td><td>Air superiority</td><td>J</td><td>155</td></tr>
          <tr><td>F-35</td><td>USA</td><td>Multirole</td><td>A</td><td>45+ [ 3 ]</td></tr>
          <tr><th colspan="5">Trainer aircraft</th></tr>
          <tr><td>T-4</td><td>Japan</td><td>Jet trainer</td><td></td><td>200</td></tr>
          <tr><th colspan="5">Helicopters</th></tr>
          <tr><td>AH-64 Apache</td><td>USA</td><td>Attack</td><td>D</td><td>12</td></tr>
          <tr><td>UH-60</td><td>USA</td><td>Utility</td><td></td><td>80</td></tr>
          <tr><th colspan="5">UAV</th></tr>
          <tr><td>RQ-4</td><td>USA</td><td>Surveillance</td><td></td><td>3</td></tr>"""
        self.assertEqual(self.count(rows), (200, 12))

    def test_a_quantity_shared_by_variants_is_counted_once(self):
        rows = """
          <tr><th>Aircraft</th><th>Type</th><th>Variant</th><th>In service</th></tr>
          <tr><th colspan="4">Combat aircraft</th></tr>
          <tr><td rowspan="2">J-10</td><td rowspan="2">Multirole</td><td>A</td><td rowspan="2">300</td></tr>
          <tr><td>S</td></tr>"""
        self.assertEqual(self.count(rows), (300, 0))

    def test_role_column_decides_when_there_are_no_sections(self):
        rows = """
          <tr><th>Type</th><th>Role</th><th>Control</th><th>Inventory</th></tr>
          <tr><td>B-52H</td><td>Bomber</td><td>Manned</td><td>76</td></tr>
          <tr><td>A-10C</td><td>CAS / Attack</td><td>Manned</td><td>162</td></tr>
          <tr><td>KC-135</td><td>Tanker</td><td>Manned</td><td>370</td></tr>
          <tr><td>MQ-9</td><td>Attack</td><td>Unmanned</td><td>200</td></tr>
          <tr><td>T-38</td><td>Fighter trainer</td><td>Manned</td><td>500</td></tr>"""
        self.assertEqual(self.count(rows), (238, 0))


class AirForceEdgeTests(unittest.TestCase):
    def count(self, body, heading="Current inventory"):
        from airforces import count_aircraft
        return count_aircraft(f"<h2>{heading}</h2><table class='wikitable'>{body}</table>")

    def test_quantities_of_two_variants_in_one_cell_are_added(self):
        rows = """
          <tr><th>Aircraft</th><th>Type</th><th>Variant</th><th>In service</th></tr>
          <tr><td>F-16</td><td>Multirole</td><td>C/D<br>A/B</td><td>10<br>36</td></tr>"""
        self.assertEqual(self.count(rows), (46, 0))

    def test_cobra_ball_and_naval_helicopters_are_not_attack_helicopters(self):
        rows = """
          <tr><th>Type</th><th>Propulsion</th><th>Role</th><th>Inventory</th></tr>
          <tr><td>RC-135 Cobra Ball</td><td>Jet</td><td>Reconnaissance</td><td>25</td></tr>
          <tr><td>AW159 Wildcat</td><td>Helicopter</td><td>Attack</td><td>22</td></tr>
          <tr><td>AH-1Z Viper</td><td>Helicopter</td><td>Close air support</td><td>189</td></tr>"""
        self.assertEqual(self.count(rows), (0, 189))

    def test_two_seat_conversion_variants_in_the_combat_section_count(self):
        rows = """
          <tr><th>Aircraft</th><th>Type</th><th>Variant</th><th>In service</th></tr>
          <tr><th colspan="4">Combat aircraft</th></tr>
          <tr><td>F-15</td><td>Air superiority</td><td>J</td><td>155</td></tr>
          <tr><td>F-15</td><td>Conversion trainer</td><td>DJ</td><td>44</td></tr>
          <tr><th colspan="4">Trainer aircraft</th></tr>
          <tr><td>T-7</td><td>Conversion trainer</td><td></td><td>40</td></tr>"""
        self.assertEqual(self.count(rows), (199, 0))

    def test_tables_of_past_years_are_ignored(self):
        rows = """
          <tr><th>Aircraft</th><th>Type</th><th>In service</th></tr>
          <tr><td>PZL P.11</td><td>Fighter</td><td>175</td></tr>"""
        self.assertEqual(self.count(rows, "Strength of the Air Force on 1 September 1939"), (0, 0))

    def test_orders_and_prototypes_are_not_in_service(self):
        rows = """
          <tr><th>Aircraft</th><th>Type</th><th>In service</th></tr>
          <tr><th colspan="3">Combat aircraft</th></tr>
          <tr><td>F-16 Block 70</td><td>Multirole</td><td>40 on order</td></tr>
          <tr><td>Ka-52</td><td>Multirole</td><td>16+25 on order</td></tr>
          <tr><td>KF-21</td><td>Multirole</td><td>6 prototypes, 1 in service</td></tr>"""
        self.assertEqual(self.count(rows), (17, 0))

    def test_a_fleet_listed_by_two_services_is_counted_once(self):
        from airforces import count_aircraft
        table = ("<table class='wikitable'><tr><th>Type</th><th>Role</th><th>In service</th></tr>"
                 "<tr><td>F-35B</td><td>Multirole</td><td>47</td></tr></table>")
        html = f"<h2>Royal Air Force</h2>{table}<h2>Fleet Air Arm</h2>{table}"
        self.assertEqual(count_aircraft(html), (47, 0))

    def test_an_attack_and_transport_helicopter_counts(self):
        rows = """
          <tr><th>Type</th><th>Class</th><th>Role</th><th>In service</th></tr>
          <tr><td>Mil Mi-24</td><td>Helicopter</td><td>Attack / transport</td><td>300</td></tr>"""
        self.assertEqual(self.count(rows), (0, 300))

    def test_aircraft_under_development_are_not_in_service(self):
        rows = """
          <tr><th>Type</th><th>Role</th><th>In service</th></tr>
          <tr><td>PAK DA</td><td>Bomber</td><td>2027</td></tr>"""
        self.assertEqual(self.count(rows, "Developmental aircraft"), (0, 0))


class AirTypeTests(unittest.TestCase):
    HEAD = "<tr><th>Aircraft</th><th>Origin</th><th>Type</th><th>Variant</th><th>In service</th></tr>"

    def types(self, body, heading="Current inventory"):
        from airforces import air_types
        return air_types(f"<h2>{heading}</h2><table class='wikitable'>{self.HEAD}{body}</table>")

    def test_every_shape_has_its_silhouette(self):
        from airtypes import combat_type
        wanted = {
            "F-15J": "heavy", "F-15E Strike Eagle": "heavy", "F/A-18E/F Super Hornet": "heavy", "Shenyang J-16": "heavy",
            "Sukhoi Su-30MKI": "heavy", "Mikoyan MiG-31": "heavy", "Sukhoi Su-34": "heavy",
            "F-16C/D Fighting Falcon": "light", "F/A-18C Hornet": "light", "CF-18 Hornet (CF-188)": "light",
            "Mikoyan MiG-29K": "light", "Mitsubishi F-2": "light", "KAI FA-50": "light",
            "Dassault Rafale": "delta", "Eurofighter Typhoon": "delta", "Chengdu J-10": "delta", "Chengdu J-7": "delta",
            "JAS 39 Gripen": "delta", "MiG-21": "delta", "IAI Kfir": "delta",
            "F-22A Raptor": "stealth", "F-35B Lightning II": "stealth", "Chengdu J-20": "stealth", "Sukhoi Su-57": "stealth",
            "B-52H Stratofortress": "bomber", "B-1 Lancer": "bomber", "Xian H-6": "bomber", "Tupolev Tu-95": "bomber",
            "Ilyushin Il-28": "bomber", "B-2 Spirit": "wing", "B-21 Raider": "wing",
            "A-10C Thunderbolt II": "attack", "Sukhoi Su-25": "attack", "Panavia Tornado": "attack", "Xian JH-7": "attack",
            "EMB 314 Super Tucano": "attack", "AC-130J Ghostrider": "attack",
        }
        for name, kind in wanted.items():
            found = combat_type(name)
            self.assertIsNotNone(found, name)
            self.assertEqual(found[1], kind, name)

    def test_the_chinese_f5_of_north_korea_is_not_the_american_one(self):
        from airtypes import combat_type
        self.assertNotEqual(combat_type("Shenyang F-5")[0], combat_type("Northrop F-5")[0])

    def test_support_aircraft_are_told_apart(self):
        found = self.types("""
          <tr><th colspan="5">AWACS</th></tr>
          <tr><td>Boeing E-767</td><td>USA</td><td>AEW&amp;C</td><td></td><td>4</td></tr>
          <tr><th colspan="5">Tanker</th></tr>
          <tr><td>Boeing KC-767</td><td>USA</td><td>Aerial refueling</td><td>KC-767J</td><td>4</td></tr>
          <tr><th colspan="5">Transport</th></tr>
          <tr><td>Airbus A400M</td><td>Spain</td><td>Transport / Tanker</td><td></td><td>53</td></tr>
          <tr><th colspan="5">Helicopters</th></tr>
          <tr><td>Kamov Ka-31</td><td>Russia</td><td>AEW</td><td></td><td>9</td></tr>
          <tr><th colspan="5">UAV</th></tr>
          <tr><td>General Atomics MQ-9 Reaper</td><td>USA</td><td>Combat</td><td></td><td>20</td></tr>
          <tr><td>RQ-4 Global Hawk</td><td>USA</td><td>Surveillance</td><td></td><td>1</td></tr>""")
        self.assertEqual(found["kinds"], {"radar": 4, "tanker": 4, "drone": 20})
        self.assertEqual(found["models"], [["E-767", "radar", 4], ["KC-767", "tanker", 4], ["MQ-9", "drone", 20]])

    def test_variants_of_a_model_are_added_and_water_bombers_are_not_bombers(self):
        found = self.types("""
          <tr><th colspan="5">Combat aircraft</th></tr>
          <tr><td>Chengdu J-10</td><td>China</td><td>Multirole</td><td>J-10A</td><td>236</td></tr>
          <tr><td>Chengdu J-10</td><td>China</td><td>Multirole</td><td>J-10C</td><td>240</td></tr>
          <tr><th colspan="5">Aerial firefighting</th></tr>
          <tr><td>Bombardier CL-215</td><td>Canada</td><td>Water bomber</td><td></td><td>10</td></tr>""")
        self.assertEqual(found["kinds"], {"delta": 476})
        self.assertEqual(found["models"], [["J-10", "delta", 476]])

    def test_the_name_is_read_beside_the_picture(self):
        from airforces import air_types
        html = """<h2>Current inventory</h2><table class='wikitable'>
          <tr><th colspan="2">Aircraft</th><th>Origin</th><th>Type</th><th>Variant</th><th>In service</th></tr>
          <tr><td></td><td>Sukhoi Su-57</td><td>Russia</td><td>stealth multirole</td><td></td><td>33</td></tr></table>"""
        self.assertEqual(air_types(html)["models"], [["Su-57", "stealth", 33]])


class AirDataTests(unittest.TestCase):
    COMBAT = ("heavy", "light", "delta", "stealth", "bomber", "wing", "attack")

    @classmethod
    def setUpClass(cls):
        with open(os.path.join(DATA, "air.json"), encoding="utf-8") as f:
            cls.air = json.load(f)
        with open(os.path.join(DATA, "countries.json"), encoding="utf-8") as f:
            cls.rows = {c["id"]: c for c in json.load(f)}

    def test_the_range_published_for_the_j20_goes_with_its_count(self):
        note = self.air["CHN"]["note"]
        self.assertEqual(note["kind"], "stealth")
        self.assertIn("300", note["text"])
        self.assertIn("500", note["text"])
        self.assertEqual(self.air["CHN"]["kinds"]["stealth"], 561)
        for name, url in note["links"]:
            self.assertTrue(name and url.startswith("https://"))

    def test_the_types_add_up_to_the_total_of_the_same_page(self):
        self.assertEqual(len(self.air), 27)
        for cid, air in self.air.items():
            counted = sum(air["kinds"].get(kind, 0) for kind in self.COMBAT)
            if self.rows[cid]["src"]["aircraft"] == "wiki-air":
                self.assertEqual(counted, self.rows[cid]["aircraft"], cid)
            self.assertEqual(sum(n for _, _, n in air["models"]), sum(air["kinds"].values()), cid)
            self.assertTrue(all(n > 0 for n in air["kinds"].values()), cid)

    def test_every_breakdown_links_to_the_page_it_comes_from(self):
        with open(os.path.join(DATA, "sources.json"), encoding="utf-8") as f:
            sources = json.load(f)
        for cid, air in self.air.items():
            self.assertRegex(sources[air["src"]]["url"], r"^https://en\.wikipedia\.org/wiki/\w", cid)

    def test_known_fleets(self):
        def fleet(cid):
            return {(name, kind): n for name, kind, n in self.air[cid]["models"]}
        usa = fleet("USA")
        self.assertEqual(usa["B-52", "bomber"], 72)
        self.assertEqual(usa["B-2", "wing"], 20)
        self.assertEqual(usa["A-10", "attack"], 162)
        self.assertEqual(usa["E-3", "radar"], 15)
        self.assertEqual(usa["KC-135", "tanker"], 376)
        self.assertEqual(fleet("CHN")["H-6", "bomber"], 219)
        self.assertEqual(fleet("CHN")["J-20", "stealth"], 500)
        self.assertEqual(fleet("RUS")["A-50", "radar"], 12)
        self.assertNotIn("bomber", self.air["ESP"]["kinds"])
        self.assertNotIn("IRN", self.air)  # its page has no readable inventory


class BasesTests(unittest.TestCase):
    def test_reads_troops_by_host_and_branch_and_skips_home_totals_and_tiny_posts(self):
        from bases import parse_bases
        head = "<tr>" + "".join(f"<th>{h}</th>" for h in
                                ["Jurisdiction", "Total", "Army", "Navy", "USAF", "USMC", "USCG"]) + "</tr>"
        row = lambda *cells: "<tr>" + "".join(f"<td>{c}</td>" for c in cells) + "</tr>"
        html = "<table class='wikitable'>" + head + "".join([
            row("United States (contiguous)", "1,102,181", "1", "1", "1", "1", "1"),
            row("Japan", "56,601", "2,770", "22,189", "12,766", "18,710", "26"),
            row("Guam", "7,537", "100", "200", "300", "400", "–"),
            row("Chad", "12", "1", "–", "1", "10", "–"),
            row("Total", "64,138", "", "", "", "", ""),
        ]) + "</table>"
        ids = {"Japan": "JPN", "Chad": "TCD", "United States (contiguous)": "USA"}
        found = parse_bases(html, ids.get)
        self.assertEqual(found, [
            {"host": "JPN", "troops": 56601, "army": 2770, "navy": 22189, "air": 12766, "marines": 18710},
            {"host": "GUM", "troops": 7537, "army": 100, "navy": 200, "air": 300, "marines": 400},
        ])


class DataTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(os.path.join(DATA, "countries.json"), encoding="utf-8") as f:
            cls.rows = {c["id"]: c for c in json.load(f)}

    def check(self, cid, field, low, high):
        value = self.rows[cid][field]
        self.assertIsNotNone(value, f"{cid}.{field} is missing")
        self.assertTrue(low <= value <= high, f"{cid}.{field}={value} not in [{low}, {high}]")

    def test_sipri_2025_spending_is_copied_exactly(self):
        self.assertEqual(self.rows["USA"]["milex"], 954387)
        self.assertEqual(self.rows["CHN"]["milex"], 335524)
        self.assertEqual(self.rows["JPN"]["milex"], 62158)

    def test_major_powers_are_in_plausible_ranges(self):
        self.check("USA", "active", 1_200_000, 1_450_000)
        self.check("CHN", "active", 1_900_000, 2_200_000)
        self.check("JPN", "active", 200_000, 300_000)
        self.check("USA", "tanks", 2000, 9000)
        self.check("CHN", "tanks", 3000, 9000)
        self.check("JPN", "tanks", 250, 1000)
        self.check("USA", "aircraft", 2000, 3800)
        self.check("CHN", "aircraft", 1500, 3200)
        self.check("JPN", "aircraft", 250, 450)
        self.check("USA", "carriers", 11, 11)
        self.check("CHN", "carriers", 3, 3)
        self.check("USA", "nukes", 3700, 3700)
        self.check("CHN", "nukes", 620, 620)
        self.check("USA", "subsNuclear", 60, 75)

    def test_every_record_has_identity_geography_and_no_invented_zero(self):
        self.assertGreaterEqual(len(self.rows), 190)
        for c in self.rows.values():
            self.assertTrue(c["name"], c["id"])
            self.assertIsNotNone(c["lat"], c["id"])
            self.assertIsInstance(c["borders"], list, c["id"])
            for field in ("milex", "active", "tanks", "aircraft"):
                if c[field] is not None:
                    self.assertIn(field, c["src"], f"{c['id']}.{field} has no source")

    def test_what_a_dollar_buys_in_each_country(self):
        with open(os.path.join(DATA, "sources.json"), encoding="utf-8") as handle:
            sources = json.load(handle)
        # GDP at market prices over GDP at purchasing power, World Bank, 2025.
        for cid, prices in {"USA": 1.0, "CHN": 0.473, "RUS": 0.354, "IND": 0.226, "JPN": 0.649}.items():
            self.assertAlmostEqual(self.rows[cid]["prices"], prices, delta=0.002, msg=cid)
            self.assertEqual(self.rows[cid]["src"]["prices"], "wb-ppp")
        self.assertIn("worldbank.org", sources["wb-ppp"]["url"])
        self.assertIsNone(self.rows["TWN"]["prices"])  # the World Bank does not list it
        for c in self.rows.values():
            if c["prices"] is not None:
                self.assertTrue(0.05 < c["prices"] < 2, f"{c['id']}: {c['prices']}")

    def test_us_troops_abroad_come_from_the_2026_report(self):
        with open(os.path.join(DATA, "bases.json"), encoding="utf-8") as f:
            troops = {b["host"]: b["troops"] for b in json.load(f) if b["owner"] == "USA"}
        self.assertEqual(troops["JPN"], 56601)
        self.assertEqual(troops["KOR"], 22332)
        self.assertEqual(troops["DEU"], 37479)

    def test_stored_retired_or_partial_fleets_do_not_replace_the_uniform_source(self):
        self.check("ISR", "tanks", 1000, 2000)    # current list adds retired Magach
        self.check("SYR", "tanks", 0, 500)        # current list is pre-war stock
        self.check("FRA", "tanks", 200, 260)      # current list adds stored tanks
        self.check("FRA", "aircraft", 250, 320)   # air page omits naval aviation
        self.check("RUS", "tanks", 2500, 3000)    # without tanks "not in service"
        self.check("GBR", "aircraft", 140, 180)   # shared F-35B counted once
        self.check("ESP", "aircraft", 137, 137)   # 67 F/A-18 and 70 Eurofighter, without the water bombers

    def test_only_six_navies_have_nuclear_powered_submarines(self):
        operators = {c["id"] for c in self.rows.values() if c["subsNuclear"]}
        self.assertEqual(operators, {"USA", "RUS", "CHN", "GBR", "FRA", "IND"})

    def test_missile_submarines_are_told_apart_from_attack_ones(self):
        nuclear = {cid: (row["subsBallistic"], row["subsCruise"], row["subsNuclear"])
                   for cid, row in self.rows.items() if row["subsNuclear"]}
        self.assertEqual(nuclear, {"USA": (14, 3, 64), "RUS": (13, 12, 38), "CHN": (6, 1, 18),
                                   "GBR": (4, 0, 10), "FRA": (4, 0, 9), "IND": (3, 0, 3)})
        self.assertEqual(self.rows["PRK"]["subsBallistic"], 0)  # its missile submarine is diesel-electric
        self.assertIsNone(self.rows["TUV"]["subsBallistic"])

    def test_helicopter_carriers_are_not_aircraft_carriers(self):
        self.assertEqual(self.rows["EGY"]["carriers"], 0)

    def test_taiwan_has_population_and_gdp(self):
        self.check("TWN", "pop", 22_000_000, 25_000_000)
        self.check("TWN", "gdp", 6e11, 1.2e12)

    def test_outlines_cover_the_territory_of_each_country(self):
        with open(os.path.join(DATA, "points.json"), encoding="utf-8") as f:
            points = json.load(f)
        self.assertGreaterEqual(len(points["JPN"]), 40)
        lats = [lat for lat, _ in points["JPN"]]
        self.assertLess(min(lats), 29)  # the southern islands are included
        self.assertGreater(max(lats), 44)
        self.assertNotIn("TUV", points)  # not drawn on the map

    def test_sparse_country_keeps_nulls(self):
        self.assertIsNone(self.rows["TUV"]["active"])
        self.assertIsNone(self.rows["TUV"]["tanks"])


class FleetTests(unittest.TestCase):
    def test_counts_only_combat_ships_commissioned_in_the_window(self):
        from bs4 import BeautifulSoup
        from fleets import count_table
        html = """<table class="wikitable"><tr><th>Class</th><th>Ship</th><th>Commissioned</th><th>Type</th></tr>
          <tr><td>A</td><td>One</td><td>2021</td><td>Destroyer</td></tr>
          <tr><td>A</td><td>Two</td><td>2019</td><td>Destroyer</td></tr>
          <tr><td>B</td><td>Three</td><td>2024</td><td>Patrol vessel</td></tr>
          <tr><td>C</td><td>Four</td><td>2023</td><td>Attack submarine</td></tr></table>"""
        page = BeautifulSoup(html, "lxml")
        self.assertEqual(count_table(page, "USA"), {"destroyers": 1, "subsNuclear": 1})
        self.assertEqual(count_table(page, "KOR"), {"destroyers": 1, "subsConv": 1})

    def test_section_rows_above_the_header_name_the_type(self):
        from bs4 import BeautifulSoup
        from fleets import count_table
        html = """<table class="wikitable"><tr><td colspan="3">Nuclear ballistic missile submarine (1)</td></tr>
          <tr><th>Class</th><th>Boat</th><th>Comm.</th></tr>
          <tr><td>Arihant</td><td>Arighaat</td><td>2024</td></tr></table>"""
        self.assertEqual(count_table(BeautifulSoup(html, "lxml"), "IND"), {"subsBallistic": 1})

    def test_ships_built_abroad_do_not_count(self):
        from bs4 import BeautifulSoup
        from fleets import count_table
        html = """<h3>Frigates</h3><table class="wikitable">
          <tr><th>Boat</th><th>Comm.</th><th>Origin</th></tr>
          <tr><td>Nilgiri</td><td>2025</td><td>India</td></tr>
          <tr><td>Tamal</td><td>2025</td><td>Russia</td></tr></table>"""
        self.assertEqual(count_table(BeautifulSoup(html, "lxml"), "IND"), {"frigates": 1})

    def test_ships_still_to_be_commissioned_do_not_count(self):
        from bs4 import BeautifulSoup
        from fleets import count_table
        html = """<h3>Corvettes</h3><table class="wikitable">
          <tr><th>Name</th><th>Estimated Commission</th></tr>
          <tr><td>Askold</td><td>Originally 2024 (not yet commissioned)</td></tr></table>"""
        self.assertEqual(count_table(BeautifulSoup(html, "lxml"), "RUS"), {})

    def test_a_submarine_rescue_ship_is_not_a_submarine(self):
        from fleets import kind_of
        self.assertEqual(kind_of("SS: Submarine", "KOR"), "subsConv")
        self.assertIsNone(kind_of("ASR-II: Submarine Rescue Ship", "KOR"))

    def test_a_class_article_counts_every_ship_of_its_own_navy(self):
        from bs4 import BeautifulSoup
        from fleets import class_ships
        head = "<tr><th>Number</th><th>Name</th><th>Commissioned</th><th>Status</th></tr>"
        html = f"""<h2>Ships of class</h2>
          <table class="wikitable"><tr><th>Number</th><th>Name</th><th>Commissioned</th><th>Notes</th></tr>
            <tr><td>1</td><td>A</td><td>2014</td><td>Sold in 2022</td></tr></table>
          <table class="wikitable">{head}<tr><td>2</td><td>B</td><td>May 2021</td><td>Active</td></tr>
            <tr><td>3</td><td>C</td><td></td><td>Active</td></tr>
            <tr><td>4</td><td>D</td><td></td><td>Fitting out</td></tr></table>
          <table class="wikitable"><tr><th>Sold abroad</th><th>Commissioned</th></tr>
            <tr><td>F1</td><td>2023</td></tr></table>
          <h3>Thailand</h3>
          <table class="wikitable">{head}<tr><td>5</td><td>E</td><td>2023</td><td>Active</td></tr></table>"""
        # The years of the ships, and how many are active without a date.
        self.assertEqual(class_ships(BeautifulSoup(html, "lxml")), ([2014, 2021], 1))

    def test_counts_the_ships_in_service_and_not_the_ones_on_order(self):
        from bs4 import BeautifulSoup
        from fleets import ships_of
        page = BeautifulSoup("""
          <h2>Surface fleet</h2><table class='wikitable'>
          <tr><th>Class</th><th>Type</th><th>Ship</th><th>Comm.</th></tr>
          <tr><th colspan="4">Frigates (2 active) + (1 on order)</th></tr>
          <tr><td>A class</td><td>Frigate</td><td>One</td><td>2001</td></tr>
          <tr><td>A class</td><td>Frigate</td><td>Two</td><td>2003</td></tr>
          <tr><td>B class</td><td>Frigate</td><td>Three</td><td>Projected 2029</td></tr>
          <tr><th colspan="4">Patrol vessels (1)</th></tr>
          <tr><td>C class</td><td>Patrol boat</td><td>Four</td><td>1999</td></tr></table>""", "lxml")
        self.assertEqual(ships_of(page, "Surface fleet", "Frigates"), 2)

    def test_the_total_a_list_states_counts_when_its_rows_are_classes(self):
        from bs4 import BeautifulSoup
        from fleets import ships_of
        page = BeautifulSoup("""
          <h2>Frigates</h2><table class='wikitable'>
          <tr><th>Class</th><th>Type</th><th>Quantity</th></tr>
          <tr><th colspan="3">Active (9)</th></tr>
          <tr><td>A class</td><td>Frigate</td><td>4</td></tr>
          <tr><td>B class</td><td>Frigate</td><td>5</td></tr></table>""", "lxml")
        self.assertEqual(ships_of(page, "Frigates", "Active"), 9)

    def test_the_fleets_of_today_match_a_count_by_hand(self):
        with open(os.path.join(DATA, "countries.json"), encoding="utf-8") as handle:
            rows = {r["id"]: r for r in json.load(handle)}
        kinds = ["carriers", "amphib", "cruisers", "destroyers", "frigates", "corvettes", "subsNuclear",
                 "subsBallistic", "subsConv"]
        # Counted on the lists of ships in service of December 2026.
        for cid, counts in {
                "CHN": [3, 82, 0, 62, 58, 50, 18, 6, 48], "USA": [11, 31, 5, 78, 0, 27, 64, 14, 0],
                "RUS": [0, 17, 3, 8, 12, 78, 38, 13, 19], "JPN": [2, 3, 0, 36, 16, 0, 0, 0, 23],
                "IND": [2, 13, 0, 13, 20, 24, 3, 3, 16], "KOR": [0, 10, 0, 13, 18, 2, 0, 0, 21],
                "GBR": [2, 3, 0, 6, 5, 0, 10, 4, 0], "FRA": [1, 3, 0, 0, 15, 0, 9, 4, 0],
                "ITA": [2, 3, 0, 2, 15, 0, 0, 0, 8], "DEU": [0, 0, 0, 0, 11, 6, 0, 0, 6],
                "ESP": [1, 2, 0, 0, 11, 0, 0, 0, 2], "TUR": [0, 5, 0, 0, 16, 4, 0, 0, 13],
                "TWN": [0, 8, 0, 4, 21, 9, 0, 0, 4], "AUS": [0, 3, 0, 3, 7, 0, 0, 0, 6]}.items():
            with self.subTest(cid):
                self.assertEqual([rows[cid][kind] for kind in kinds], counts)
                self.assertEqual(rows[cid]["src"]["frigates"], f"navy-{cid}")


class IndustryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(os.path.join(DATA, "industry.json"), encoding="utf-8") as f:
            cls.rows = json.load(f)
        with open(os.path.join(DATA, "sources.json"), encoding="utf-8") as f:
            cls.sources = json.load(f)

    def test_manufacturing_value_added_comes_from_the_world_bank(self):
        self.assertAlmostEqual(self.rows["CHN"]["mva"] / 1e12, 4.82, delta=0.05)
        self.assertEqual(self.rows["CHN"]["mvaSrc"], "wb-mva")

    def test_steel_and_arms_sales(self):
        self.assertAlmostEqual(self.rows["CHN"]["steel"], 960.8, delta=0.05)
        self.assertEqual(self.rows["USA"]["armsRevenue"], 351820)
        self.assertEqual(self.rows["RUS"]["armsCompanies"], 2)

    def test_the_shipyards_of_the_world(self):
        share = {cid: row["yards"] for cid, row in self.rows.items() if "yards" in row}
        self.assertEqual(share["CHN"], 54.6)
        self.assertEqual(share["USA"], 0.04)
        self.assertLessEqual(sum(share.values()), 100)
        for cid in share:
            self.assertIn(self.rows[cid]["yardsSrc"], self.sources, cid)
        self.assertGreater(share["CHN"] / share["USA"], 1000)

    def test_published_rates_keep_their_source(self):
        self.assertEqual(self.rows["RUS"]["shells"]["perYear"], 3_400_000)
        self.assertTrue(self.rows["RUS"]["shells"]["wartime"])
        self.assertEqual(self.rows["USA"]["tanks"]["perYear"], 109)
        self.assertEqual(self.rows["CHN"]["aircraft"]["perYear"], 200)
        for cid, row in self.rows.items():
            for kind in ("tanks", "aircraft", "shells"):
                if row.get(kind):
                    self.assertGreaterEqual(row[kind]["perYear"], 0)
                    self.assertIn(row[kind]["src"], self.sources, f"{cid}.{kind}")
                    self.assertTrue(self.sources[row[kind]["src"]]["url"].startswith("https://"))

    def test_the_names_are_those_used_in_spanish(self):
        with open(os.path.join(os.path.dirname(__file__), "..", "app", "data", "countries.json"), encoding="utf-8") as handle:
            names = {row["id"]: row["name"] for row in json.load(handle)}
        self.assertEqual({key: names[key] for key in ("IRN", "GRD", "SLE", "SWZ", "MLI", "KGZ")},
                         {"IRN": "Irán", "GRD": "Granada", "SLE": "Sierra Leona", "SWZ": "Eswatini",
                          "MLI": "Malí", "KGZ": "Kirguistán"})

    def test_what_the_map_is_drawn_from_is_credited(self):
        for key in ("airbases", "searoute", "blue-marble", "posts", "ne-places"):
            self.assertIn(key, sorted(self.sources))
            self.assertTrue(self.sources[key]["url"].startswith("https://"), key)

    def test_ship_commissionings_are_yearly_averages_of_2021_2025(self):
        self.assertGreater(self.rows["CHN"]["ships"]["destroyers"], 2)
        self.assertGreater(self.rows["USA"]["ships"]["subsNuclear"], 0.5)
        self.assertNotIn("subsConv", self.rows["USA"]["ships"])
        self.assertNotIn("subsNuclear", self.rows["KOR"]["ships"])
        self.assertGreater(self.rows["JPN"]["ships"]["frigates"], 1)

    def test_the_ships_of_the_largest_yards_match_a_count_by_hand(self):
        def total(cid):
            return {kind: round(5 * n) for kind, n in self.rows[cid]["ships"].items()}
        self.assertEqual(total("CHN"), {"carriers": 1, "amphib": 4, "destroyers": 17, "frigates": 10, "corvettes": 9})
        self.assertEqual(total("USA"), {"amphib": 2, "destroyers": 6, "corvettes": 13, "subsNuclear": 5})
        # Four of the Yasen class and four of the Borei class, which carry ballistic missiles.
        self.assertEqual(total("RUS"), {"frigates": 1, "corvettes": 8, "subsNuclear": 4, "subsBallistic": 4, "subsConv": 6})
        self.assertEqual(total("KOR"), {"amphib": 1, "destroyers": 1, "frigates": 8, "subsConv": 3})
        self.assertEqual(total("IND"), {"carriers": 1, "amphib": 1, "destroyers": 4, "frigates": 3, "corvettes": 3,
                                        "subsBallistic": 1, "subsConv": 4})

    def test_a_count_that_leaves_ships_out_says_so(self):
        # Destroyers 10, frigates 4 and nuclear submarines 6 are active in the source without a date.
        self.assertEqual(self.rows["CHN"]["shipsNote"],
                         "Es un mínimo: la fuente da por activos otros 20 sin fecha de entrada (10 destructores, "
                         "4 fragatas y 6 submarinos nucleares) y no detalla los submarinos convencionales")
        self.assertEqual([cid for cid, row in self.rows.items() if "shipsNote" in row], ["CHN"])

    def test_producers_are_listed_with_their_article(self):
        for cid in ("USA", "CHN", "RUS"):
            self.assertIn("wikipedia.org", self.rows[cid]["makes"]["tanks"]["url"])
            self.assertIn("wikipedia.org", self.rows[cid]["makes"]["aircraft"]["url"])

    def test_no_production_is_invented(self):
        self.assertIsNone(self.rows.get("TUV", {}).get("ships"))
        self.assertIsNone(self.rows.get("PRK", {}).get("ships"))
        self.assertNotIn("tanks", self.rows.get("BOL", {}).get("makes", {}))


class ClimateTests(unittest.TestCase):
    def test_only_the_countries_of_the_game_with_a_figure_of_the_same_year(self):
        import climate

        def row(cid, date, value):
            return {"countryiso3code": cid, "date": date, "value": value}

        rows = [row("WLD", "2024", 39632.71), row("PER", "2024", 69.268), row("OLD", "2023", 5.0),
                row("NUL", "2024", None), row("ARB", "2024", 2000.0)]
        self.assertEqual(climate.build(rows, {"PER", "OLD", "NUL", "XXX"}),
                         {"year": 2024, "world": 39632.7, "co2": {"PER": 69.27}})

    def test_the_figures_are_those_of_the_world_bank(self):
        with open(os.path.join(DATA, "climate.json"), encoding="utf-8") as handle:
            found = json.load(handle)
        with open(os.path.join(DATA, "sources.json"), encoding="utf-8") as handle:
            sources = json.load(handle)
        self.assertEqual((found["year"], found["world"], found["co2"]["PER"]), (2024, 39632.7, 69.27))
        self.assertEqual(sources["wb-co2"]["year"], found["year"])
        self.assertNotIn("TWN", found["co2"])  # the World Bank has no figure of it, and none is filled in
        self.assertLess(sum(found["co2"].values()), found["world"])
        self.assertGreater(sum(found["co2"].values()), 0.9 * found["world"])


class ScienceTests(unittest.TestCase):
    def test_only_the_countries_of_the_game_with_a_recent_figure(self):
        import science

        def row(cid, date, value):
            return {"countryiso3code": cid, "date": date, "value": value}

        rows = [row("CHL", "2022", 717.64), row("SYC", "2005", 150.0), row("PER", "2024", None), row("WLD", "2018", 1400.0)]
        self.assertEqual(science.build(rows, {"CHL", "SYC", "PER"}), {"CHL": [717.6, 2022]})

    def test_the_figures_are_those_of_the_world_bank(self):
        with open(os.path.join(DATA, "science.json"), encoding="utf-8") as handle:
            found = json.load(handle)
        with open(os.path.join(DATA, "countries.json"), encoding="utf-8") as handle:
            people = {country["id"]: country["pop"] for country in json.load(handle)}
        with open(os.path.join(DATA, "sources.json"), encoding="utf-8") as handle:
            sources = json.load(handle)
        self.assertGreater(len(found), 120)
        self.assertLessEqual(set(found), set(people))
        self.assertTrue(all(value > 0 and 2010 <= year <= 2026 for value, year in found.values()))
        total = {cid: value * people[cid] / 1e6 for cid, (value, _) in found.items()}
        self.assertAlmostEqual(total["CHL"], 14042, delta=20)
        self.assertGreater(total["CHN"], total["USA"])
        for cid in ("PER", "PRK", "ISR", "TWN"):  # they publish none, and none is filled in
            self.assertNotIn(cid, found)
        self.assertIn("wb-scientists", sources)
        self.assertIn("20.000 M US$ de 1996", sources["tech-nuclear-us"]["name"])
        # The first two levels of the newest branches say where their price comes from.
        for branch in ("think", "teach", "roads", "space"):
            for level in "12":
                self.assertIn(f"tech-{branch}-{level}", sources)
        self.assertIn("Altay", sources["tech-land-1"]["name"])


class TechnologyTests(unittest.TestCase):
    def setUp(self):
        with open(os.path.join(DATA, "tech.json"), encoding="utf-8") as handle:
            self.rows = json.load(handle)
        with open(os.path.join(DATA, "sources.json"), encoding="utf-8") as handle:
            self.sources = json.load(handle)

    def test_the_figures_are_those_of_their_source(self):
        # [value, year, source] of the World Bank; Taiwan's come from the OECD and the CIA.
        self.assertEqual(self.rows["KOR"]["rd"], [4.94, 2023, "wb-rd"])
        self.assertEqual(self.rows["CHN"]["patents"], [1672001, 2024, "wb-patents"])
        self.assertEqual(self.rows["CHN"]["hitech"], [913953896393, 2025, "wb-hitech"])
        self.assertEqual(self.rows["IND"]["urban"], [35.7, 2025, "wb-urban"])
        self.assertEqual(self.rows["TWN"]["rd"], [4.1, 2024, "wiki-rd"])

    def test_every_figure_has_a_known_source_and_nothing_is_filled_in(self):
        for cid, row in self.rows.items():
            for key in ("rd", "hitech", "patents", "urban"):
                if key in row:
                    self.assertIn(row[key][2], self.sources, (cid, key))
        self.assertNotIn("rd", self.rows["PRK"])

    def test_impossible_or_very_old_figures_are_left_out(self):
        # The World Bank gives Venezuela 7,851,616,267 % of its output on research in 2016.
        self.assertNotIn("rd", self.rows["VEN"])
        for cid, row in self.rows.items():
            self.assertLessEqual(row.get("rd", [0])[0], 10, cid)
            self.assertLessEqual(row.get("urban", [0])[0], 100, cid)
            for key in ("rd", "hitech", "patents"):
                if key in row:
                    self.assertGreaterEqual(row[key][1], 2010, (cid, key))

    def test_what_a_country_makes_links_to_its_article(self):
        makes = {cid: row["makes"] for cid, row in self.rows.items() if "makes" in row}
        self.assertGreaterEqual(len(makes), 20)
        kinds = {"ship", "submarine", "missile", "defence", "drone", "space",
                 "stealth", "bomber", "nuclearSub", "hypersonic", "satnav"}
        for cid, made in makes.items():
            for kind, item in made.items():
                self.assertIn(kind, kinds)
                self.assertTrue(item["url"].startswith("https://en.wikipedia.org/wiki/"), (cid, kind))
        self.assertEqual(set(makes["USA"]), kinds)
        self.assertNotIn("space", makes["GBR"])

    def test_the_most_advanced_weapons_are_only_of_who_has_them_in_service(self):
        makes = {cid: row["makes"] for cid, row in self.rows.items() if "makes" in row}
        having = lambda kind: {cid for cid, made in makes.items() if kind in made}
        # "There are currently only three countries that operate strategic heavy bombers."
        for kind in ("stealth", "bomber", "hypersonic"):
            self.assertEqual(having(kind), {"USA", "CHN", "RUS"}, kind)
        self.assertEqual(having("nuclearSub"), {"USA", "RUS", "GBR", "FRA", "CHN", "IND"})
        self.assertEqual(makes["RUS"]["satnav"]["model"], "GLONASS")


class PortTests(unittest.TestCase):
    COAST = [[(0.0, 0.0), (0.0, 10.0)]]  # along the equator
    LANES = [(5.0, -1.0)]

    def kept(self, here, coast=COAST):
        from maps import by_the_sea
        return [port[0] for port in by_the_sea(here, coast, self.LANES)]

    def test_ports_far_inland_or_on_another_sea_are_left_out(self):
        here = [("Costa", 0.1, 5.0), ("Río", 0.6, 5.0), ("Interior", 3.0, 5.0), ("Otro mar", 0.1, 9.9)]
        self.assertEqual(self.kept(here), ["Costa", "Río"])

    def test_a_country_with_none_by_the_sea_keeps_the_closest(self):
        self.assertEqual(self.kept([("Lejos", 3.0, 5.0), ("Cerca", 2.0, 5.0)]), ["Cerca"])

    def test_a_country_the_map_does_not_draw_keeps_its_ports(self):
        self.assertEqual(self.kept([("Isla", 3.0, 5.0)], coast=None), ["Isla"])


class MapTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(os.path.join(DATA, "airbases.json"), encoding="utf-8") as f:
            cls.bases = json.load(f)
        with open(os.path.join(DATA, "sea.json"), encoding="utf-8") as f:
            cls.sea = json.load(f)

    def test_air_bases_of_the_listed_countries(self):
        self.assertGreaterEqual(len(self.bases["CHN"]), 80)
        self.assertGreaterEqual(len(self.bases["USA"]), 100)
        self.assertGreaterEqual(len(self.bases["PRK"]), 20)
        self.assertGreaterEqual(len(self.bases["RUS"]), 60)
        for cid, rows in self.bases.items():
            for name, lat, lng in rows:
                self.assertTrue(name, cid)
                self.assertTrue(-90 <= lat <= 90 and -180 <= lng <= 180, f"{cid} {name}")

    def test_names_of_air_bases_are_short_and_not_repeated(self):
        for cid, rows in self.bases.items():
            names = [name for name, _, _ in rows]
            self.assertEqual(len(names), len(set(names)), cid)
            for name in names:
                self.assertNotRegex(name, r"[\[(/]|Air ?[Bb]ase|Airport|Airfield|Air Force|AFS$|PAF|defunct", f"{cid} {name}")
                self.assertLessEqual(len(name), 24, f"{cid} {name}")

    def test_the_main_air_bases_are_there(self):
        wanted = {
            "TWN": ["Hsinchu", "Hualien", "Tainan", "Chiayi", "Ching Chuan Kang"],
            "IRN": ["Mehrabad", "Tabriz", "Hamadán", "Bushehr", "Bandar Abbas", "Isfahán"],
            "UKR": ["Starokostiantyniv", "Vasylkiv", "Ozerne", "Myrhorod", "Kulbákino", "Lutsk", "Ivano-Frankivsk"],
            "KOR": ["Osan", "Kunsan", "Daegu", "Suwon"], "BEL": ["Florennes", "Kleine-Brogel"],
            "EGY": ["Cairo Oeste", "Beni Suef", "Fayid"], "USA": ["Kadena", "Nellis", "Hickam", "Andersen"],
            "IND": ["Ambala", "Pathankot", "Hasimara"], "PAK": ["Masroor", "Shahbaz"],
        }
        for cid, names in wanted.items():
            here = [name for name, _, _ in self.bases[cid]]
            for name in names:
                self.assertIn(name, here, cid)

    def test_places_without_aircraft_are_not_air_bases(self):
        here = " | ".join(name for name, _, _ in self.bases["USA"])
        for name in ("Meade", "Darby", "Menwith", "Croughton", "Molesworth", "Radar", "Sasebo", "Academy", "Warren"):
            self.assertNotIn(name, here)

    def test_no_two_air_bases_in_the_same_place(self):
        for cid, rows in self.bases.items():
            for i, a in enumerate(rows):
                for b in rows[:i]:
                    self.assertGreater(abs(a[1] - b[1]) + abs(a[2] - b[2]), 0.02, f"{cid} {a} {b}")

    def test_airfields_a_country_does_not_control_are_not_its_own(self):
        for cid, name in (("GEO", "Sukhumi"), ("SOM", "Berbera"), ("CYP", "Ercan"), ("CYP", "Nicosia"), ("MDA", "Tiraspol")):
            self.assertNotIn(name, " | ".join(row[0] for row in self.bases[cid]), cid)

    def test_ukraine_does_not_get_airfields_in_occupied_territory(self):
        names = [name for name, _, _ in self.bases["UKR"]]
        self.assertGreaterEqual(len(names), 4)
        for name, lat, lng in self.bases["UKR"]:
            self.assertFalse(lat <= 46.25 and 32.4 <= lng <= 36.7, name)

    def test_the_sea_network_joins_the_great_navies(self):
        edges = self.sea["edges"]
        links = {}
        for a, b in zip(edges[0::3], edges[1::3]):
            links.setdefault(a, []).append(b)
            links.setdefault(b, []).append(a)
        start = self.sea["ports"]["CHN"][0][3]
        seen, queue = {start}, [start]
        while queue:
            for other in links.get(queue.pop(), []):
                if other not in seen:
                    seen.add(other)
                    queue.append(other)
        for cid in ("USA", "JPN", "RUS", "GBR", "IND", "BRA", "ZAF"):
            self.assertTrue(all(port[3] in seen for port in self.sea["ports"][cid]), cid)

    def test_ports_only_on_coasts_and_naval_bases_marked(self):
        self.assertNotIn("BOL", self.sea["ports"])
        self.assertNotIn("CHE", self.sea["ports"])
        self.assertIn(("Norfolk", 1), [(p[0], p[4]) for p in self.sea["ports"]["USA"]])
        self.assertTrue(any(p[4] for p in self.sea["ports"]["CHN"]))
        for cid, name in (("JPN", "Sasebo"), ("GBR", "Portsmouth"), ("FRA", "Toulon"), ("FRA", "Brest")):
            self.assertIn((name, 1), [(p[0], p[4]) for p in self.sea["ports"][cid]])

    def test_every_port_is_by_the_sea_of_its_country(self):
        for cid, name in (("CHN", "Daqing"), ("CHN", "Haikou"), ("USA", "Atlanta"), ("USA", "Minneapolis"),
                          ("CAN", "Calgary"), ("BRA", "Manaus"), ("SAU", "Riyadh"), ("POL", "Warszawa"),
                          ("CRI", "San Jose"), ("IRN", "Anzali"), ("SOM", "Berbera")):
            self.assertNotIn(name, " | ".join(port[0] for port in self.sea["ports"][cid]), cid)
        for cid, name in (("BEL", "Antwerpen"), ("IRN", "Khorramshahr"), ("RUS", "Petropavlovsk-Kamchatsky"), ("TUV", "Funafuti")):
            self.assertIn(name, [port[0] for port in self.sea["ports"][cid]], cid)

    def test_the_map_files_are_small(self):
        self.assertLess(os.path.getsize(os.path.join(DATA, "sea.json")), 450_000)
        self.assertLess(os.path.getsize(os.path.join(DATA, "airbases.json")), 200_000)


class PostTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(os.path.join(DATA, "posts.json"), encoding="utf-8") as f:
            cls.posts = json.load(f)
        with open(os.path.join(DATA, "countries.json"), encoding="utf-8") as f:
            cls.rows = {c["id"]: c for c in json.load(f)}

    def seats(self, cid, branch):
        return {(p["name"], p["place"]) for p in self.posts[cid] if p["branch"] == branch}

    def test_every_country_is_directed_from_somewhere(self):
        self.assertEqual(set(self.posts), set(self.rows))
        for cid, posts in self.posts.items():
            self.assertTrue(any(p["branch"] == "chief" for p in posts), cid)
            for p in posts:
                self.assertIn(p["branch"], ("chief", "air", "sea", "land"), cid)
                self.assertTrue(p["name"] and p["place"], cid)
                self.assertTrue(-90 <= p["lat"] <= 90 and -180 <= p["lng"] <= 180, cid)
                self.assertTrue(p.get("capital") or p["url"].startswith("https://en.wikipedia.org/wiki/"), cid)
            self.assertEqual(len(posts), len({(p["branch"], p["name"]) for p in posts}), cid)

    def test_known_headquarters(self):
        self.assertEqual(self.seats("JPN", "sea"), {("Flota de Autodefensa", "Yokosuka")})
        self.assertIn(("Flota del Mar Oriental", "Ningbo"), self.seats("CHN", "sea"))
        self.assertIn(("Teatro de Operaciones Oriental", "Nankín"), self.seats("CHN", "chief"))
        self.assertIn(("El Pentágono", "Arlington, Virginia"), self.seats("USA", "chief"))

    def test_headquarters_are_where_their_name_says(self):
        def at(cid, name):
            return next((p["lat"], p["lng"]) for p in self.posts[cid] if p["name"] == name)
        for cid, name, lat, lng in (("CHN", "Flota del Mar Oriental", 29.9, 121.6), ("USA", "Flota del Pacífico", 21.35, -157.95),
                                    ("RUS", "Flota del Norte", 69.07, 33.42), ("GBR", "Mando Aéreo y Espacial", 51.68, -0.80),
                                    ("IND", "Mando Naval Oriental", 17.7, 83.3), ("TUR", "2.º Ejército", 38.35, 38.3)):
            found = at(cid, name)
            self.assertAlmostEqual(found[0], lat, delta=0.4, msg=name)
            self.assertAlmostEqual(found[1], lng, delta=0.4, msg=name)

    def test_only_headquarters_abroad_name_their_host(self):
        for cid, posts in self.posts.items():
            for p in posts:
                if "host" in p:
                    self.assertIn(p["host"], self.rows)
                    self.assertNotEqual(p["host"], cid)
        hosts = {p["name"]: p.get("host") for p in self.posts["USA"]}
        self.assertEqual(hosts["7.ª Flota"], "JPN")
        self.assertIsNone(hosts["El Pentágono"])

    def test_a_country_without_a_known_headquarters_is_directed_from_its_capital(self):
        here = {cid: self.posts[cid][0] for cid in ("TUV", "SWE", "MAR", "UNK", "SSD", "PSE", "ZAF")}
        self.assertTrue(all(p["capital"] for p in here.values()))
        self.assertEqual(here["SWE"]["place"], "Estocolmo")
        self.assertEqual(here["MAR"]["place"], "Rabat")
        self.assertEqual(here["ZAF"]["place"], "Pretoria")
        self.assertEqual(here["PSE"]["place"], "Ramala")
        self.assertAlmostEqual(here["TUV"]["lat"], -8.5, delta=0.3)
        # Only where the capital does share the name of the country.
        assumed = [cid for cid, posts in self.posts.items() if posts[0].get("capital") and posts[0]["place"] == self.rows[cid]["name"]]
        self.assertLessEqual(set(assumed), {"LUX", "DJI", "SMR", "MCO", "SGP", "TUN", "VAT"})


class GroundTests(unittest.TestCase):
    ROOT = os.path.join(os.path.dirname(__file__), "..", "app", "ground")

    @classmethod
    def setUpClass(cls):
        with open(os.path.join(cls.ROOT, "index.json"), encoding="utf-8") as f:
            cls.index = json.load(f)

    def test_every_sheet_is_there_and_nothing_else(self):
        from PIL import Image
        listed = {os.path.join(level, f"{name}.webp") for level, names in self.index["levels"].items() for name in names}
        found = {os.path.relpath(os.path.join(folder, f), self.ROOT)
                 for folder, _, files in os.walk(self.ROOT) for f in files if f.endswith(".webp")}
        self.assertEqual(listed, found)
        for name in listed:
            with Image.open(os.path.join(self.ROOT, name)) as picture:
                self.assertEqual(picture.size, (self.index["side"], self.index["side"]), name)

    def test_no_level_is_missing_on_the_way_in(self):
        self.assertEqual(sorted(self.index["levels"]), ["3", "4", "5", "6", "7"])
        for level in (3, 4, 5):
            self.assertEqual(len(self.index["levels"][str(level)]), 4 ** (level - 3))

    def test_the_picture_is_light_enough_to_publish(self):
        sizes = [os.path.getsize(os.path.join(folder, f)) for folder, _, files in os.walk(self.ROOT) for f in files]
        self.assertLess(sum(sizes), 34_000_000)
        self.assertLess(max(sizes), 1_000_000)
        self.assertLess(len(sizes), 200)

    def test_the_closest_level_covers_the_land(self):
        from ground import mercator_row
        close = set(self.index["levels"]["7"])
        with open(os.path.join(DATA, "points.json"), encoding="utf-8") as f:
            points = json.load(f)
        for cid in ("CHN", "JPN", "USA", "POL", "IND", "PAK", "FRA", "GBR", "TUR", "GRC", "ARG", "KOR", "TWN", "UKR", "ISR", "IRN"):
            for lat, lng in points[cid]:
                if -56.5 < lat < 76:
                    sheet = f"{min(15, int((lng + 180) / 360 * 16))}-{int(mercator_row(lat, 16))}"
                    self.assertIn(sheet, close, (cid, lat, lng))


if __name__ == "__main__":
    unittest.main()
