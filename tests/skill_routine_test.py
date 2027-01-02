"""Tests for skills/carga-routine. Run: py tests/skill_routine_test.py"""
import copy
import datetime as dt
import json
import os
import re
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(ROOT, "skills", "carga-routine", "scripts"))
import routine as R  # noqa: E402

TODAY = dt.date(2027, 1, 1)  # a Friday


def app_file(*path):
    with open(os.path.join(ROOT, *path), encoding="utf-8") as f:
        return f.read()


def draft(slot=None, **more):
    return {"days": [{"name": "A", "slots": [slot or {"ex": "bench-barbell", "sets": 3, "reps": "8-10"}]}], **more}


def one(slot):
    """Builds a one-exercise routine and returns the slot."""
    return R.build(draft(slot), TODAY)[0]["days"][0]["slots"][0]


class SameAsTheApp(unittest.TestCase):
    """The skill repeats lists that live in the app. These fail if the two drift apart."""

    def test_muscles(self):
        block = re.search(r"export const MUSCLES = \{(.*?)\};", app_file("js", "stats.js"), re.S)[1]
        self.assertEqual(set(re.findall(r"'([a-z-]+)':", block)), R.MUSCLES)

    def test_equipment(self):
        block = re.search(r"export const EQUIP_NAMES = \{(.*?)\};", app_file("js", "equipment.js"), re.S)[1]
        self.assertEqual(set(re.findall(r"(\w+):", block)), R.EQUIP)

    def test_warm_up_sets(self):
        block = re.search(r"export const WARM_UPS = (\[.*?\]\])\n", app_file("js", "progression.js"))[1]
        self.assertEqual([[tuple(x) for x in scheme] for scheme in json.loads(block)], R.WARM_UPS)

    def test_catalogue_has_every_exercise_of_the_bundled_routine(self):
        catalogue = R.load_catalogue("es")
        for ex_id, e in json.loads(app_file("data", "routine.json"))["exercises"].items():
            self.assertEqual(catalogue.get(ex_id), e, ex_id)

    def test_the_app_has_the_same_catalogue(self):
        app = json.loads(app_file("data", "exercises.json"))
        english = {k: e["name"] for k, e in R.load_catalogue("en").items()}
        self.assertEqual({k: e.pop("en") for k, e in app.items()}, english)
        for e in app.values():
            e.pop("gif", None)
            e.pop("similar", None)
        self.assertEqual(app, R.load_catalogue("es"))

    def test_bundled_routine_passes(self):
        self.assertEqual(R.check(json.loads(app_file("data", "routine.json")))[0], [])


class Catalogue(unittest.TestCase):
    def test_every_row_is_valid_and_unique(self):
        for lang in ("en", "es"):
            c = R.load_catalogue(lang)
            names = [e["name"] for e in c.values()]
            self.assertEqual(len(names), len(set(names)))
            r = R.build(draft(), TODAY)[0]
            r["exercises"] = c
            self.assertEqual(R.check(r)[0], [])
        rows = app_file("skills", "carga-routine", "references", "exercises.csv").strip().splitlines()
        self.assertEqual(len(rows) - 1, len(c))


class Build(unittest.TestCase):
    def test_rebuilds_the_bundled_routine(self):
        want = json.loads(app_file("data", "routine.json"))
        days = []
        for d in want["days"]:
            slots = []
            for s in d["slots"]:
                kind = want["exercises"][s["ex"]]["kind"]
                reps = {"max": "max", "time": f"{s['hi']} s", "distance": f"{s['lo']}-{s['hi']} m"}.get(kind, f"{s['lo']}-{s['hi']}")
                x = {k: s[k] for k in ("ex", "alts", "sets", "note", "optional", "rest")}
                if s["rpe"]:
                    x.update(rpe=f"{s['rpe'][0]}-{s['rpe'][1]}", rpeLast=s["rpeLast"])
                x["warm"] = [[w["pct"], w["reps"]] for w in s.get("warm", [])]
                slots.append({**x, "reps": reps})
            days.append({"name": d["name"], "weekday": R.WEEKDAYS[d["weekday"]], "slots": slots,
                         "warmup": d["warmup"], "cooldown": d["cooldown"]})
        got, assumed = R.build({"name": want["name"], "lang": "es", "start": want["block"]["start"],
                                "phases": want["block"]["phases"], "days": days}, TODAY)
        self.assertEqual(assumed, {})
        for e in got["exercises"].values():
            e.pop("dial", None)
            e.pop("cableShuffled", None)
        for r in (got, want):
            r.pop("version")
            for d in r["days"]:
                for s in d["slots"]:
                    s.pop("goal")
                    s.setdefault("warm", [])
        self.assertEqual(got, want)

    def test_one_rep_number_becomes_a_range(self):
        for text, want in {"12": (10, 12), "15": (12, 15), "5": (4, 5), "1": (1, 1), "5-5": (5, 5), "8–10": (8, 10)}.items():
            s = one({"ex": "bench-barbell", "sets": 3, "reps": text})
            self.assertEqual((s["lo"], s["hi"]), want, text)

    def test_time_distance_and_max(self):
        self.assertEqual(one({"ex": "plank", "sets": 3, "reps": "45 s"})["hi"], 45)
        self.assertEqual(one({"ex": "plank", "sets": 3, "reps": "1:30"})["lo"], 90)
        s = one({"ex": "paseo-granjero", "sets": 3, "reps": "30-40 m"})
        self.assertEqual((s["lo"], s["hi"]), (30, 40))
        s = one({"ex": "flexiones-fallo", "sets": 1, "reps": "max"})
        self.assertEqual((s["lo"], s["hi"], s["rpe"], s["rest"]), (None, None, None, 0))

    def test_effort(self):
        base = {"ex": "bench-barbell", "sets": 3, "reps": "8-10"}
        cases = [({"rpe": "8"}, [8, 8], 8), ({"rpe": 8.5}, [8, 9], 9), ({"rir": "2"}, [8, 8], 8), ({"rir": "1-3"}, [7, 9], 9),
                 ({"rir": "0"}, [10, 10], 10), ({"rpe": "8-9", "rpeLast": 10}, [8, 9], 10), ({"rpe": None}, None, None), ({}, [8, 9], 9)]
        for extra, rpe, last in cases:
            s = one({**base, **extra})
            self.assertEqual((s["rpe"], s["rpeLast"]), (rpe, last), extra)

    def test_pounds(self):
        s = one({"ex": "bench-barbell", "sets": 3, "reps": "8-10", "start": {"w": "135 lb"}})
        self.assertEqual(s["start"], {"w": 61.2, "reps": 8})

    def test_start_aims_for_the_written_number(self):
        for reps, start, want in [("5", {"w": 80}, 5), ("8-10", {"w": 80}, 8), ("8-10", {"w": 80, "reps": 9}, 9)]:
            self.assertEqual(one({"ex": "bench-barbell", "sets": 5, "reps": reps, "start": start})["start"]["reps"], want)

    def test_warm(self):
        base = {"ex": "bench-barbell", "sets": 3, "reps": "8-10"}
        for given, want in [(None, []), (0, []), (1, [(50, 10)]), ([[0, 8], [50, 5]], [(0, 8), (50, 5)]), (2, [(50, 10), (70, 5)]), ([[60, 8]], [(60, 8)])]:
            s = one({**base, "warm": given})
            self.assertEqual(([(x["pct"], x["reps"]) for x in s["warm"]], s["sets"]), (want, 3), given)
        for bad in ({**base, "warm": 5}, {**base, "warm": ["light"]}, {"ex": "plank", "sets": 3, "reps": "45 s", "warm": 1}):
            with self.assertRaises(R.DraftError):
                one(bad)

    def test_no_invented_start_weight(self):
        self.assertNotIn("start", one({"ex": "push-ups", "sets": 3, "reps": "12"}))

    def test_defaults_are_reported(self):
        r, assumed = R.build(draft(), TODAY)
        self.assertEqual(r["block"]["start"], "2027-01-04")  # next Monday
        self.assertEqual(r["block"]["phases"], ["full"] * 4)
        self.assertEqual(len(assumed), 5)
        self.assertGreater(r["version"], json.loads(app_file("data", "routine.json"))["version"])

    def test_start_can_be_today(self):
        d = draft()
        d["days"][0]["weekday"] = "friday"
        self.assertEqual(R.build(d, TODAY)[0]["block"]["start"], "2027-01-01")

    def test_stacks_follow_the_gym(self):
        slot = {"ex": "crunch-polea", "sets": 3, "reps": "15", "alts": ["crunch-machine"]}
        ex = R.build(draft(slot), TODAY)[0]["exercises"]
        self.assertEqual((ex["crunch-polea"]["cableShuffled"], ex["crunch-machine"]["dial"]), (False, False))
        ex = R.build(draft(slot, gym={"dial": True, "cableShuffled": True}), TODAY)[0]["exercises"]
        self.assertEqual((ex["crunch-polea"]["cableShuffled"], ex["crunch-machine"]["dial"]), (True, True))

    def test_bad_drafts_say_where(self):
        base = {"ex": "bench-barbell", "sets": 3, "reps": "8-10"}
        for change, words in [({"ex": "nope"}, "catalogue"), ({"reps": "a few"}, "reps"), ({"reps": None}, "missing"), ({"rest": "long"}, "rest"),
                              ({"rpe": 8, "rir": 2}, "not both"), ({"alts": ["plank"]}, "counted differently"), ({"start": 60}, "start")]:
            with self.assertRaises(R.DraftError) as e:
                one({**base, **change})
            self.assertIn("Day 1, exercise 1", str(e.exception))
            self.assertIn(words, str(e.exception))


class SharedExamples(unittest.TestCase):
    """tests/drafts.json runs against the app too, in draft.test.js. Both must build the same routine."""
    cases = json.loads(app_file("tests", "drafts.json"))

    def test_good(self):
        for case in self.cases["good"]:
            got = R.build(copy.deepcopy(case["draft"]), TODAY)[0]
            self.assertEqual(R.check(got)[0], [], case["name"])
            got = json.loads(json.dumps(got))
            del got["version"]
            for e in got["exercises"].values():
                e.pop("dial", None)
                e.pop("cableShuffled", None)
            self.assertEqual(got, case["routine"], case["name"])

    def test_bad(self):
        for case in self.cases["bad"]:
            try:
                errors = R.check(R.build(copy.deepcopy(case["draft"]), TODAY)[0])[0]
            except R.DraftError as e:
                errors = [e]
            self.assertTrue(errors, case["name"])


class Check(unittest.TestCase):
    def setUp(self):
        self.good = R.build(draft({"ex": "bench-barbell", "sets": 3, "reps": "8-10", "start": {"w": 60}}), TODAY)[0]
        self.assertEqual(R.check(self.good), ([], []))

    def broken(self, change):
        r = copy.deepcopy(self.good)
        change(r, r["days"][0], r["days"][0]["slots"][0], r["exercises"]["bench-barbell"])
        return R.check(r)

    def test_errors(self):
        cases = {
            "no warm-up list": lambda r, d, s, e: d.pop("warmup"),
            "no exercises": lambda r, d, s, e: d.update(slots=[]),
            "markup in an id": lambda r, d, s, e: d.update(id='d1"><img>'),
            "wrong day number": lambda r, d, s, e: d.update(number=2),
            "weekday as text": lambda r, d, s, e: d.update(weekday="monday"),
            "unknown exercise": lambda r, d, s, e: s.update(ex="nope"),
            "unknown alternative": lambda r, d, s, e: s.update(alts=["nope"]),
            "zero sets": lambda r, d, s, e: s.update(sets=0),
            "reps upside down": lambda r, d, s, e: s.update(lo=10, hi=8),
            "RPE 11": lambda r, d, s, e: s.update(rpe=[8, 11]),
            "warm-up over 100%": lambda r, d, s, e: s.update(warm=[dict(pct=150, reps=5)]),
            "warm-up as a number": lambda r, d, s, e: s.update(warm=2),
            "rest as text": lambda r, d, s, e: s.update(rest="1:30"),
            "negative barbell": lambda r, d, s, e: s["start"].update(w=-10),
            "unknown muscle": lambda r, d, s, e: e.update(primary="traps"),
            "no secondary list": lambda r, d, s, e: e.pop("secondary"),
            "reps on plain bodyweight": lambda r, d, s, e: e.update(equip="bodyweight"),
            "wrong multiplier": lambda r, d, s, e: e.update(mult=4),
            "impossible date": lambda r, d, s, e: r["block"].update(start="2027-02-30"),
            "unknown phase": lambda r, d, s, e: r["block"].update(phases=["rest"]),
            "no phases": lambda r, d, s, e: r["block"].update(phases=[]),
        }
        for name, change in cases.items():
            self.assertTrue(self.broken(change)[0], name)

    def test_not_a_routine(self):
        for x in (None, [], {}, {"days": []}, {"exercises": {}, "days": {}, "block": {}}):
            self.assertTrue(R.check(x)[0], x)

    def test_warnings(self):
        cases = {
            "warm-up as heavy as work": lambda r, d, s, e: s.update(warm=[dict(pct=95, reps=5)]),
            "bar not counted": lambda r, d, s, e: s["start"].update(w=15),
            "same exercise twice": lambda r, d, s, e: d["slots"].append({**s, "id": "d1-2"}),
            "two days on one weekday": lambda r, d, s, e: r["days"].append({**copy.deepcopy(d), "id": "d2", "number": 2, "slots": [{**s, "id": "d2-1"}]}),
            "unused exercise": lambda r, d, s, e: r["exercises"].update(extra=dict(e)),
        }
        for name, change in cases.items():
            errors, warnings = self.broken(change)
            self.assertEqual((errors, len(warnings)), ([], 1), name)


if __name__ == "__main__":
    unittest.main()
