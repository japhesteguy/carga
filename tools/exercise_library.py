"""Check data/exercise-library.csv, then build data/exercises.json, which Carga reads, and data/exercise-library.html to browse it.

Usage: py tools/exercise_library.py

The first ten columns are the same as in skills/carga-routine/references/exercises.csv,
so a row can be copied there as it is. That puts it in Carga. The extra ones:
  status  "carga" if the exercise is already in Carga, "new" if not
  gif     link to the GIF at ExerciseDB. Links only: their terms forbid keeping copies
  gif_match  "same", or "similar" when the GIF shows a close variation
  wger    number of the wger exercise the Spanish name was based on
"""
import csv
import html
import json
import os
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, os.path.join(ROOT, "skills", "carga-routine", "scripts"))
import routine  # noqa: E402

LIBRARY = os.path.join(ROOT, "data", "exercise-library.csv")
PAGE = os.path.join(ROOT, "data", "exercise-library.html")
APP = os.path.join(ROOT, "data", "exercises.json")
GIF = "https://static.exercisedb.dev/media/"


def read(path):
    with open(path, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def problems(rows, catalogue):
    """Every row must be one the app and the routine skill would accept."""
    out = []
    for key in ("id", "en", "es"):
        seen = set()
        for r in rows:
            v = r[key].strip().lower()
            if not v or v in seen:
                out.append(f"{r['id']}: {key} is empty or repeated ({r[key]!r})")
            seen.add(v)
    exercises = {}
    for r in rows:
        if r["compound"] not in ("0", "1") or r["uni"] not in ("0", "1") or not r["mult"].isdecimal():
            out.append(f"{r['id']}: compound and uni must be 0 or 1, and mult a number")
            continue
        exercises[r["id"]] = dict(name=r["es"], equip=r["equip"], kind=r["kind"], primary=r["primary"] or None,
                                  secondary=r["secondary"].split(), compound=r["compound"] == "1",
                                  uni=r["uni"] == "1", mult=int(r["mult"]))
        if r["gif"] and not (r["gif"].startswith(GIF) and r["gif"].endswith(".gif")):
            out.append(f"{r['id']}: gif is not an ExerciseDB link")
        if r["gif_match"] not in (("same", "similar") if r["gif"] else ("",)):
            out.append(f"{r['id']}: gif_match should say same or similar, and be empty without a gif")
    errors, _ = routine.check(dict(version=1, name="x", block=dict(start="2027-01-04", phases=["full"]),
                                   exercises=exercises, days=[]))
    out += [e for e in errors if e.startswith("exercise ")]
    # Rows that are already in Carga must stay identical to the catalogue
    mine = {r["id"]: r for r in rows}
    for c in catalogue:
        r = mine.get(c["id"])
        if r is None:
            out.append(f"{c['id']}: in Carga but missing here")
        elif any(r[k] != v for k, v in c.items()):
            out.append(f"{c['id']}: differs from Carga's catalogue")
    known = {c["id"] for c in catalogue}
    out += [f"{r['id']}: status should be {want}" for r in rows
            for want in ["carga" if r["id"] in known else "new"] if r["status"] != want]
    return out


def app_json(rows):
    """What Carga reads: its exercises with both names, and the code of the GIF."""
    catalogue = routine.load_catalogue("es")
    out = {}
    for r in rows:
        if r["status"] != "carga":
            continue
        out[r["id"]] = e = {**catalogue[r["id"]], "en": r["en"]}
        if r["gif"]:
            e["gif"] = r["gif"].removeprefix(GIF).removesuffix(".gif")
        if r["gif_match"] == "similar":
            e["similar"] = True
    return "{\n" + ",\n".join(f"{json.dumps(k)}: {json.dumps(e, ensure_ascii=False)}" for k, e in out.items()) + "\n}\n"


def page(rows):
    e = html.escape
    cards = "\n".join(
        f'<li data-status="{e(r["status"])}" data-gif="{e(r["gif_match"] or "none")}">'
        + (f'<img loading="lazy" width="180" height="180" src="{e(r["gif"])}" alt="{e(r["en"])}">' if r["gif"]
           else '<div class="none">No GIF</div>')
        + f'<b>{e(r["es"])}</b><span>{e(r["en"])}</span><small>{e(r["primary"] or "-")} · {e(r["equip"])} · {e(r["id"])}{" · similar GIF" if r["gif_match"] == "similar" else ""}</small></li>'
        for r in rows)
    return f"""<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Exercise library</title>
<style>
body {{ font: 15px/1.4 system-ui, sans-serif; margin: 1rem; color: #1c1c1c; background: #f4f4f2 }}
header {{ position: sticky; top: 0; padding: .6rem 0; background: #f4f4f2; display: flex; gap: .6rem; flex-wrap: wrap; align-items: center }}
input, select {{ font: inherit; padding: .4rem .6rem }}
ul {{ list-style: none; padding: 0; display: grid; gap: .8rem; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)) }}
li {{ background: #fff; border-radius: 8px; padding: .7rem; display: flex; flex-direction: column }}
li[hidden] {{ display: none }}
img, .none {{ width: 180px; height: 180px; align-self: center }}
.none {{ display: grid; place-items: center; background: #eee; color: #666 }}
span, small {{ color: #555 }}
small {{ overflow-wrap: anywhere }}
</style>
<header>
<input id="q" type="search" placeholder="Search in English or Spanish" aria-label="Search">
<select id="s" aria-label="Show"><option value="">All</option><option value="new">New</option><option value="carga">Already in Carga</option><option value="similar">Similar GIF</option><option value="none">Without a GIF</option></select>
<output id="n"></output>
</header>
<ul>
{cards}
</ul>
<p>GIFs: <a href="https://ascendapi.com">AscendAPI (ExerciseDB)</a>, non-commercial use. Spanish names of new exercises based on <a href="https://wger.de">wger</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>, adapted.</p>
<script>
const plain = t => t.normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase();
const items = [...document.querySelectorAll("li")].map(el => [el, plain(el.textContent)]);
const q = document.getElementById("q"), s = document.getElementById("s"), n = document.getElementById("n");
function show() {{
  let count = 0;
  for (const [el, text] of items) {{
    const ok = plain(q.value).split(/\\s+/).every(w => text.includes(w))
      && (!s.value || el.dataset.status === s.value || el.dataset.gif === s.value);
    el.hidden = !ok;
    count += ok;
  }}
  n.textContent = count + " exercises";
}}
q.oninput = s.onchange = show;
show();
</script>
"""


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    rows = read(LIBRARY)
    bad = problems(rows, read(routine.CATALOGUE))
    for p in bad:
        print("ERROR:", p)
    if bad:
        sys.exit(f"{len(bad)} to fix. The page was not built.")
    with open(PAGE, "w", encoding="utf-8", newline="\n") as f:
        f.write(page(rows))
    with open(APP, "w", encoding="utf-8", newline="\n") as f:
        f.write(app_json(rows))
    new = [r for r in rows if r["status"] == "new"]
    print(f"OK: {len(rows)} exercises, {len(new)} new. With GIF: {sum(bool(r['gif']) for r in rows)}, "
          f"new ones with GIF: {sum(bool(r['gif']) for r in new)}")


if __name__ == "__main__":
    main()
