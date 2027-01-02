"""Build and check routine files for the Carga app. Standard library only.

  python routine.py build draft.json -o carga-routine-name.json
  python routine.py check carga-routine-name.json
  python routine.py ids carga-backup.json
"""
import argparse
import csv
import datetime as dt
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
CATALOGUE = os.path.join(HERE, "..", "references", "exercises.csv")

MUSCLES = {"chest", "lats", "mid-back", "front-delts", "side-delts", "rear-delts", "biceps", "triceps", "forearms",
           "abs", "obliques", "quads", "hamstrings", "glutes", "glute-med", "adductors", "calves"}
EQUIP = {"dumbbell", "barbell", "ez", "tbar", "legpress", "machine", "cable", "bodyload", "heels", "bodyweight"}
KINDS = {"load", "time", "distance", "max"}
PHASES = {"full", "deload", "calibration"}
WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]
DEFAULT_DAYS = {1: [1], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6],
                7: [1, 2, 3, 4, 5, 6, 0]}
ONE_NUMBER = {8: 6, 10: 8, 12: 10, 15: 12, 20: 15}  # a single rep count -> bottom of its range, as the app does
# Warm-up sets by how many there are: (percent of the working weight, reps), as the app does
WARM_UPS = [[], [(50, 10)], [(50, 10), (70, 5)], [(40, 10), (60, 6), (80, 3)], [(40, 10), (55, 6), (70, 4), (85, 2)]]
ID = re.compile(r"(?!constructor$)[a-z0-9]+(-[a-z0-9]+)*")
MAX_TYPED = 600  # the app's number box stops here


class DraftError(Exception):
    pass


def is_int(v):
    return isinstance(v, int) and not isinstance(v, bool)


def is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def mmss(seconds):
    return f"{seconds // 60}:{seconds % 60:02d}"


def read_json(path):
    try:
        with open(path, encoding="utf-8-sig") as f:
            return json.load(f)
    except OSError as e:
        sys.exit(f"ERROR: can't open {path}: {e.strerror}")
    except ValueError as e:
        sys.exit(f"ERROR: {path} is not valid JSON: {e}")


def load_catalogue(lang):
    out = {}
    with open(CATALOGUE, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            out[r["id"]] = dict(name=r["es" if lang == "es" else "en"], equip=r["equip"], kind=r["kind"],
                                primary=r["primary"] or None, secondary=r["secondary"].split(),
                                compound=r["compound"] == "1", uni=r["uni"] == "1", mult=int(r["mult"]))
    return out


# ---------- draft -> file ----------

def parse_seconds(text):
    m = re.fullmatch(r"(\d+):([0-5]\d)", text)
    return int(m[1]) * 60 + int(m[2]) if m else None


def parse_reps(text, kind, where):
    """Returns lo, hi in the unit of the exercise."""
    t = str(text).strip().lower().replace("–", "-").replace("—", "-")
    if kind == "max":
        if t not in ("max", "amrap", "failure", "fallo"):
            raise DraftError(f'{where}: this exercise is done to failure, so reps must be "max", not "{text}"')
        return None, None
    if kind == "time":
        t = re.sub(r"\s*(seconds|segundos|secs?|segs?|s)$", "", t)
        last = t.split("-")[-1].strip()
        seconds = parse_seconds(last) or (int(last) if last.isdecimal() else None)
        if not seconds:
            raise DraftError(f'{where}: this exercise is timed, so reps must look like "45 s" or "1:00", not "{text}"')
        return seconds, seconds
    if kind == "distance":
        if not re.search(r"\d\s*(m|metres|meters|metros)$", t):
            raise DraftError(f'{where}: this exercise is measured in metres, so reps must look like "30-40 m", not "{text}"')
        t = re.sub(r"\s*(metres|meters|metros|m)$", "", t)
    m = re.fullmatch(r"(\d+)(?:\s*-\s*(\d+))?", t)
    if not m:
        raise DraftError(f'{where}: can\'t read reps "{text}". Use "8-10" or "12"')
    hi = int(m[2] or m[1])
    if m[2]:
        return int(m[1]), hi
    if kind == "distance":
        return max(1, hi - 10), hi
    if hi in ONE_NUMBER:
        return ONE_NUMBER[hi], hi
    return (hi if hi <= 3 else hi - 1 if hi <= 7 else hi - 2 if hi <= 14 else hi - 3), hi


def parse_pair(value, where, what):
    m = re.fullmatch(r"(\d+(?:\.\d+)?)(?:\s*[-–]\s*(\d+(?:\.\d+)?))?", str(value).strip().replace(",", "."))
    if not m:
        raise DraftError(f'{where}: can\'t read {what} "{value}"')
    a, b = float(m[1]), float(m[2] or m[1])
    return min(a, b), max(a, b)


def whole_rpe(low, high):
    """The app rates effort from 6 to 10 in whole numbers. 8.5 becomes 8-9."""
    clamp = lambda n: max(6, min(10, int(n)))
    return [clamp(low // 1), clamp(-(-high // 1))]


def parse_rpe(s, kind, where, assumed):
    if kind in ("time", "max"):
        return None, None
    if "rir" in s and "rpe" in s:
        raise DraftError(f"{where}: give rpe or rir, not both")
    if s.get("rir") is not None:
        a, b = parse_pair(s["rir"], where, "RIR")
        rpe = whole_rpe(10 - b, 10 - a)
    elif "rpe" not in s and "rir" not in s:
        rpe = [8, 9]
        assumed.setdefault("RPE 8-9", []).append(where)
    elif s.get("rpe") is None:
        return None, None
    else:
        rpe = whole_rpe(*parse_pair(s["rpe"], where, "RPE"))
    last = s.get("rpeLast")
    return rpe, rpe[1] if last is None else whole_rpe(*parse_pair(last, where, "rpeLast"))[1]


def parse_rest(value, ex, sets, where, assumed):
    if value is None:
        if ex["kind"] == "max" and sets == 1:
            return 0
        rest = 150 if ex["compound"] else 90
        assumed.setdefault(f"rest {mmss(rest)}", []).append(where)
        return rest
    if is_int(value):
        return value
    text = str(value).strip()
    seconds = parse_seconds(text)
    if seconds is None:
        raise DraftError(f'{where}: can\'t read rest "{value}". Use "1:30" or a number of seconds')
    return seconds


def parse_warm(value, kind, where):
    """A number of warm-up sets, or a list of [percent, reps]."""
    if not value:
        return []
    if kind != "load":
        raise DraftError(f"{where}: only exercises with weight and reps can have warm-up sets. Put it in the day's warmup")
    if is_int(value):
        if not 1 <= value < len(WARM_UPS):
            raise DraftError(f"{where}: warm must be 0 to {len(WARM_UPS) - 1} sets")
        value = WARM_UPS[value]
    if not isinstance(value, list) or any(not isinstance(x, (list, tuple)) or len(x) != 2 for x in value):
        raise DraftError(f'{where}: warm must be a number of sets or a list such as [[50, 10], [70, 5]]')
    return [dict(pct=pct, reps=reps) for pct, reps in value]


def parse_start(start, lo, where):
    if not isinstance(start, dict) or "w" not in start:
        raise DraftError(f'{where}: start must look like {{"w": 60}}')
    w = start["w"]
    if isinstance(w, str):
        m = re.fullmatch(r"(-?\d+(?:[.,]\d+)?)\s*(kg|lbs?)?", w.strip().lower())
        if not m:
            raise DraftError(f'{where}: can\'t read weight "{w}"')
        w = float(m[1].replace(",", "."))
        if m[2] and m[2].startswith("lb"):
            w = round(w / 2.20462, 1)
    if not is_num(w):
        raise DraftError(f"{where}: start weight must be a number")
    out = dict(w=int(w) if w == int(w) else w, reps=start.get("reps", lo))
    if start.get("note"):
        out["note"] = start["note"]
    return out


def parse_weekday(value, where):
    if is_int(value) and 0 <= value <= 6:
        return value
    name = str(value).strip().lower()
    if name not in WEEKDAYS:
        raise DraftError(f'{where}: weekday must be an English name such as "monday", not "{value}"')
    return WEEKDAYS.index(name)


def items(value, where):
    out = []
    for x in value or []:
        if isinstance(x, str):
            x = [x, ""]
        if isinstance(x, dict):
            x = [x.get("name"), x.get("dose", "")]
        if not isinstance(x, list) or len(x) != 2 or not all(isinstance(v, str) for v in x):
            raise DraftError(f'{where}: warm-up and stretches must look like ["Name", "15 reps"]')
        out.append(dict(name=x[0], dose=x[1]))
    return out


def build(draft, today):
    """Returns the routine and the list of defaults it used."""
    assumed = {}
    lang = draft.get("lang", "en")
    catalogue = load_catalogue(lang)
    changes = draft.get("exercises") or {}
    gym = draft.get("gym") or {}
    days_in = draft.get("days")
    if not isinstance(days_in, list) or not 1 <= len(days_in) <= 7:
        raise DraftError("days: the app needs 1 to 7 days")

    exercises = {}

    def exercise(ex_id, where):
        if ex_id in exercises:
            return exercises[ex_id]
        if ex_id not in catalogue and ex_id not in changes:
            raise DraftError(f'{where}: "{ex_id}" is not in the catalogue. Use a catalogue id or define it in "exercises"')
        base = catalogue.get(ex_id) or dict(name=None, equip=None, kind="load", primary=None, secondary=[],
                                            compound=False, uni=False, mult=None)
        e = {**base, **changes.get(ex_id, {})}
        if e["mult"] is None:
            raise DraftError(f'{ex_id}: a new exercise needs "mult" (see references/format.md)')
        # Written for every stack so a phone never falls back to another gym's setup.
        if e["equip"] == "machine":
            e.setdefault("dial", bool(gym.get("dial", False)))
        if e["equip"] == "cable":
            e.setdefault("cableShuffled", bool(gym.get("cableShuffled", False)))
        exercises[ex_id] = e
        return e

    given = [d.get("weekday") is not None for d in days_in]
    if any(given) and not all(given):
        raise DraftError("days: give every day a weekday, or none of them")
    if not any(given):
        assumed["weekdays " + ", ".join(WEEKDAYS[w].capitalize() for w in DEFAULT_DAYS[len(days_in)])] = []

    days = []
    for n, d in enumerate(days_in, 1):
        slots = []
        for i, s in enumerate(d.get("slots") or [], 1):
            where = f"Day {n}, exercise {i}"
            if not s.get("ex"):
                raise DraftError(f'{where}: "ex" is missing')
            ex = exercise(s["ex"], where)
            where = f"{where} ({ex['name']})"
            for a in s.get("alts") or []:
                other = exercise(a, where)
                if other["kind"] != ex["kind"]:
                    raise DraftError(f'{where}: the alternative "{a}" is counted differently ({other["kind"]}, not {ex["kind"]})')
            for key in ("sets", "reps"):
                if s.get(key) is None:
                    raise DraftError(f'{where}: "{key}" is missing')
            lo, hi = parse_reps(s["reps"], ex["kind"], where)
            rpe, last = parse_rpe(s, ex["kind"], where, assumed)
            slot = dict(id=f"d{n}-{i}", ex=s["ex"], alts=list(s.get("alts") or []), sets=s["sets"], lo=lo, hi=hi,
                        goal=f"{s['sets']} x {s['reps']}", rpe=rpe, rpeLast=last,
                        rest=parse_rest(s.get("rest"), ex, s["sets"], where, assumed),
                        note=s.get("note") or "", optional=bool(s.get("optional", False)),
                        warm=parse_warm(s.get("warm"), ex["kind"], where))
            if s.get("start") is not None:
                # "5 x 5 at 84 kg" aims for 5. A written range starts at its bottom.
                written_range = re.search(r"\d\s*[-–—]\s*\d", str(s["reps"]))
                slot["start"] = parse_start(s["start"], lo if written_range else hi, where)
            slots.append(slot)
        weekday = parse_weekday(d["weekday"], f"Day {n}") if all(given) else DEFAULT_DAYS[len(days_in)][n - 1]
        days.append(dict(id=f"d{n}", number=n, name=d.get("name") or f"{'Día' if lang == 'es' else 'Day'} {n}", weekday=weekday, slots=slots,
                         warmup=items(d.get("warmup"), f"Day {n}"), cooldown=items(d.get("cooldown"), f"Day {n}")))

    start = draft.get("start")
    if not start:
        ahead = (days[0]["weekday"] - (today.weekday() + 1)) % 7
        start = (today + dt.timedelta(days=ahead)).isoformat()
        assumed[f"start date {start}"] = []
    phases = draft.get("phases")
    if not phases:
        phases = ["full"] * 4
        assumed["4 normal weeks, none lighter"] = []
    unused = sorted(set(changes) - set(exercises))
    if unused:
        raise DraftError(f'exercises: defined but not used on any day: {", ".join(unused)}')
    routine = dict(version=int(today.strftime("%Y%m%d")), name=draft.get("name") or ("Mi rutina" if lang == "es" else "My routine"),
                   block=dict(start=start, phases=phases), exercises=exercises, days=days)
    return routine, assumed


# ---------- checks on the final file ----------

def check(r):
    """Returns errors (the app would break or mislead) and warnings (probably a mistake)."""
    errors, warnings = [], []
    err, warn = errors.append, warnings.append
    if not isinstance(r, dict) or not isinstance(r.get("exercises"), dict) or not isinstance(r.get("days"), list) \
            or not isinstance(r.get("block"), dict):
        return ["This is not a routine file: it needs exercises, days and block"], []
    text = lambda v: isinstance(v, str) and v.strip() != ""

    if not is_num(r.get("version")):
        err("version must be a number")
    if not text(r.get("name")):
        err("name is missing")

    start = None
    try:
        if not re.fullmatch(r"\d{4}-\d\d-\d\d", str(r["block"].get("start"))):
            raise ValueError
        start = dt.date.fromisoformat(r["block"]["start"])
    except ValueError:
        err("block.start must be a real date, YYYY-MM-DD")
    phases = r["block"].get("phases")
    if not isinstance(phases, list) or not phases or any(p not in PHASES for p in phases):
        err(f"block.phases must list one of {sorted(PHASES)} for each week")

    exercises = r["exercises"]
    for k, e in exercises.items():
        at = f"exercise {k}"
        if not ID.fullmatch(k):
            err(f"{at}: ids may only have lowercase letters, numbers and single hyphens")
        if not isinstance(e, dict):
            err(f"{at}: must be an object")
            continue
        if not text(e.get("name")):
            err(f"{at}: name is missing")
        if e.get("equip") not in EQUIP:
            err(f"{at}: equip must be one of {sorted(EQUIP)}")
        if e.get("kind") not in KINDS:
            err(f"{at}: kind must be one of {sorted(KINDS)}")
        if e.get("primary") is not None and e.get("primary") not in MUSCLES:
            err(f"{at}: unknown muscle {e.get('primary')!r}")
        second = e.get("secondary")
        if not isinstance(second, list) or any(m not in MUSCLES for m in second):
            err(f"{at}: secondary must be a list of known muscles")
        elif e.get("primary") in second:
            err(f"{at}: the main muscle is also listed as secondary")
        for key in ("compound", "uni"):
            if not isinstance(e.get(key), bool):
                err(f"{at}: {key} must be true or false")
        for key in ("dial", "cableShuffled"):
            if key in e and not isinstance(e[key], bool):
                err(f"{at}: {key} must be true or false")
        if (e.get("equip") == "bodyweight") != (e.get("kind") in ("time", "max")):
            err(f"{at}: equipment 'bodyweight' goes with kind 'time' or 'max' only. For bodyweight reps use 'bodyload'")
        allowed = {"time": {0}, "distance": {0}, "max": {1}}.get(e.get("kind"), {2, 4} if e.get("uni") is True else {1, 2})
        if e.get("mult") not in allowed:
            err(f"{at}: mult should be {' or '.join(map(str, sorted(allowed)))}, not {e.get('mult')!r}")

    if not 1 <= len(r["days"]) <= 7:
        err("the app needs 1 to 7 days")
    day_ids, slot_ids, weekdays, used, starts = set(), set(), {}, set(), {}
    for n, d in enumerate(r["days"], 1):
        at = f"day {n}"
        if not isinstance(d, dict):
            err(f"{at}: must be an object")
            continue
        if not isinstance(d.get("id"), str) or not ID.fullmatch(d["id"]) or d["id"] in day_ids:
            err(f"{at}: id is missing, repeated or has characters that are not allowed")
        day_ids.add(str(d.get("id")))
        if d.get("number") != n:
            err(f"{at}: number should be {n}")
        if not text(d.get("name")):
            err(f"{at}: name is missing")
        if not is_int(d.get("weekday")) or not 0 <= d["weekday"] <= 6:
            err(f"{at}: weekday must be 0 (Sunday) to 6")
        elif d["weekday"] in weekdays:
            warn(f"{at}: same weekday as day {weekdays[d['weekday']]}. The app will open on the first of the two")
        else:
            weekdays[d["weekday"]] = n
        for key in ("warmup", "cooldown"):
            v = d.get(key)
            if not isinstance(v, list) or any(not isinstance(x, dict) or not text(x.get("name"))
                                              or not isinstance(x.get("dose"), str) for x in v):
                err(f"{at}: {key} must be a list of name and dose")
        slots = d.get("slots")
        if not isinstance(slots, list) or not slots:
            err(f"{at}: has no exercises")
            continue
        if all(isinstance(s, dict) and s.get("optional") is True for s in slots):
            warn(f"{at}: every exercise is optional")
        tracks = set()
        for i, s in enumerate(slots, 1):
            sat = f"{at}, exercise {i}"
            if not isinstance(s, dict):
                err(f"{sat}: must be an object")
                continue
            if not isinstance(s.get("id"), str) or not ID.fullmatch(s["id"]) or s["id"] in slot_ids:
                err(f"{sat}: id is missing, repeated or has characters that are not allowed")
            slot_ids.add(str(s.get("id")))
            e = exercises.get(s.get("ex")) if isinstance(s.get("ex"), str) else None
            if not isinstance(e, dict):
                err(f"{sat}: exercise {s.get('ex')!r} is not defined")
                continue
            sat = f"{sat} ({e.get('name')})"
            used.add(s["ex"])
            alts = s.get("alts")
            if not isinstance(alts, list) or any(not isinstance(a, str) or a not in exercises or a == s["ex"] for a in alts):
                err(f"{sat}: alts must list other defined exercises")
            else:
                used.update(alts)
            if not is_int(s.get("sets")) or not 1 <= s["sets"] <= 12:
                err(f"{sat}: sets must be 1 to 12")
            if not is_int(s.get("rest")) or not 0 <= s["rest"] <= 900:
                err(f"{sat}: rest must be 0 to 900 seconds")
            elif s["rest"] > 300:
                warn(f"{sat}: rest is {mmss(s['rest'])}. Is that right?")
            if not isinstance(s.get("note"), str):
                err(f"{sat}: note must be text")
            if not isinstance(s.get("optional"), bool):
                err(f"{sat}: optional must be true or false")

            lo, hi, kind = s.get("lo"), s.get("hi"), e.get("kind")
            if kind == "max":
                if lo is not None or hi is not None:
                    err(f"{sat}: lo and hi must be null for sets to failure")
            elif not is_int(lo) or not is_int(hi) or not 1 <= lo <= hi:
                err(f"{sat}: reps must be whole numbers, lowest first")
            elif kind == "time":
                if lo != hi or not 5 <= hi <= MAX_TYPED:
                    err(f"{sat}: time must be one value from 5 to {MAX_TYPED} seconds. Put longer cardio in the warm-up or cooldown")
            elif hi > 200:
                err(f"{sat}: {hi} is more than the app allows (200)")
            elif kind == "load" and hi > 30:
                warn(f"{sat}: {hi} reps. Is that right?")

            rpe, last = s.get("rpe"), s.get("rpeLast")
            if kind in ("time", "max") and rpe is not None:
                err(f"{sat}: no RPE on timed sets or sets to failure")
            if rpe is None:
                if last is not None:
                    err(f"{sat}: rpeLast needs rpe")
            elif not isinstance(rpe, list) or len(rpe) != 2 or any(not is_int(x) or not 6 <= x <= 10 for x in rpe) or rpe[0] > rpe[1]:
                err(f"{sat}: rpe must be two whole numbers from 6 to 10")
            elif not is_int(last) or not 6 <= last <= 10:
                err(f"{sat}: rpeLast must be 6 to 10")

            warm = s.get("warm", [])
            if not isinstance(warm, list) or len(warm) > 4 or any(
                    not isinstance(x, dict) or not is_num(x.get("pct")) or not 0 <= x["pct"] <= 100
                    or not is_int(x.get("reps")) or not 1 <= x["reps"] <= 30 for x in warm):
                err(f"{sat}: warm must list up to 4 sets, each with pct (0 to 100) and reps (1 to 30)")
            elif warm and kind != "load":
                err(f"{sat}: only exercises with weight and reps can have warm-up sets")
            elif any(x["pct"] > 90 for x in warm):
                warn(f"{sat}: a warm-up set above 90% of the working weight. Is it a real set?")

            track = (s["ex"], lo, hi)
            if track in tracks:
                warn(f"{sat}: twice on the same day with the same range. The app would raise the weight too early")
            tracks.add(track)
            st = s.get("start")
            if st is not None:
                if not isinstance(st, dict) or not is_num(st.get("w")) or not is_int(st.get("reps")) or st["reps"] < 1:
                    err(f"{sat}: start needs a weight and a whole number of reps")
                elif kind not in ("load", "distance"):
                    err(f"{sat}: this exercise has no weight, so it can't have a starting one")
                else:
                    w, equip = st["w"], e.get("equip")
                    if w < 0 and equip != "bodyload":
                        err(f"{sat}: only assisted bodyweight exercises can have a negative weight")
                    bar = {"barbell": 20, "ez": 10}.get(equip)
                    if bar and w < bar:
                        warn(f"{sat}: {w} kg is lighter than a usual bar ({bar} kg). Weights must include the bar")
                    if equip == "dumbbell" and w > 60:
                        warn(f"{sat}: {w} kg in each dumbbell. Is that the sum of both?")
                    if starts.setdefault(track, w) != w:
                        warn(f"{sat}: starts at {w} kg here and {starts[track]} kg on another day. They share one progression, so only the first one trained counts")
    for k in sorted(set(exercises) - used):
        warn(f"exercise {k} is not used on any day")
    return errors, warnings


# ---------- output ----------

def summary(r):
    b = r["block"]
    print(f"\n{r['name']}: {len(b['phases'])} weeks from {b['start']} ({', '.join(b['phases'])})")
    for d in r["days"]:
        print(f"\nDay {d['number']}, {WEEKDAYS[d['weekday']].capitalize()}: {d['name']}"
              f"  [{len(d['warmup'])} warm-up, {len(d['cooldown'])} cooldown]")
        for i, s in enumerate(d["slots"], 1):
            e = r["exercises"][s["ex"]]
            unit = " m" if e["kind"] == "distance" else ""
            reps = "max" if s["hi"] is None else mmss(s["hi"]) if e["kind"] == "time" \
                else f"{s['hi']}{unit}" if s["lo"] == s["hi"] else f"{s['lo']}-{s['hi']}{unit}"
            parts = [f"{s['sets']} x {reps}"]
            if s.get("warm"):
                parts.insert(0, "W " + ", ".join(f"{x['pct']}% x {x['reps']}" for x in s["warm"]))
            if s["rpe"]:
                parts.append(f"RPE {s['rpe'][1]}" + (f", last {s['rpeLast']}" if s["rpeLast"] != s["rpe"][1] else ""))
            parts.append(f"rest {mmss(s['rest'])}")
            if s.get("start"):
                parts.append(f"start {s['start']['w']} kg x {s['start']['reps']}")
            if s["alts"]:
                parts.append("or " + ", ".join(r["exercises"][a]["name"] for a in s["alts"]))
            if s["optional"]:
                parts.append("optional")
            print(f"  {i}. {e['name']} [{e['equip']}]: {'; '.join(parts)}" + (f" | {s['note']}" if s["note"] else ""))


def report(errors, warnings):
    for e in errors:
        print(f"ERROR: {e}")
    for w in warnings:
        print(f"WARNING: {w}")


def main():
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description="Build and check routine files for the Carga app.")
    sub = p.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("build", help="turn a draft into a routine file")
    b.add_argument("draft")
    b.add_argument("-o", "--out", required=True)
    c = sub.add_parser("check", help="check a finished routine file")
    c.add_argument("file")
    k = sub.add_parser("ids", help="list exercise ids in a backup or routine file")
    k.add_argument("file")
    a = p.parse_args()

    if a.cmd == "ids":
        data = read_json(a.file)
        found = (data.get("routine") or data).get("exercises") if isinstance(data, dict) else None
        if not isinstance(found, dict):
            sys.exit("ERROR: no exercises in this file")
        for ex_id, e in sorted(found.items()):
            print(f"{ex_id}\t{e.get('name')}\t{e.get('equip')}")
        gym = (data.get("settings") or {}).get("equipment") or {}
        gym = {key: gym[key] for key in ("dial", "cableShuffled") if key in gym}
        if gym:
            print(f'\nUse this in the draft: "gym": {json.dumps(gym)}')
        return

    assumed = {}
    if a.cmd == "build":
        try:
            routine, assumed = build(read_json(a.draft), dt.date.today())
        except DraftError as e:
            sys.exit(f"ERROR: {e}")
    else:
        routine = read_json(a.file)
    errors, warnings = check(routine)
    report(errors, warnings)
    if errors:
        sys.exit(f"\n{len(errors)} to fix. " + ("Nothing was written." if a.cmd == "build" else "Don't load this file."))
    summary(routine)
    if assumed:
        print("\nAssumed (tell the person):")
        for what, where in assumed.items():
            print(f"  - {what}" + (f": {len(where)} exercises" if where else ""))
    if a.cmd == "build":
        with open(a.out, "w", encoding="utf-8", newline="\n") as f:
            json.dump(routine, f, ensure_ascii=False, indent=1)
        print(f"\nOK: wrote {a.out}")
    else:
        print("\nOK: the app can load this file")


if __name__ == "__main__":
    main()
