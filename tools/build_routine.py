"""Turn the routine spreadsheet into carga-routine.json, a file to load in Settings.

Usage: py tools/build_routine.py "<routine.xlsx>" <version> <block start, YYYY-MM-DD>

Sets, reps, rest, RPE, notes and stretches are read from the spreadsheet.
Equipment and muscles come from the EXERCISES table below. A new exercise in the
spreadsheet stops the script until it has a line here. Keep an exercise's id
unchanged between routines: the id is what links it to its history in the app.
"""
import io
import json
import os
import re
import sys
import zipfile
import xml.etree.ElementTree as ET

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
M = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def ex(name, equip, primary, secondary=(), *, kind="load", compound=False, uni=False, mult=1):
    return dict(name=name, equip=equip, kind=kind, primary=primary, secondary=list(secondary),
                compound=compound, uni=uni, mult=mult)


# mult: how many times weight x reps is lifted (two dumbbells, both sides)
EXERCISES = {
    "press-plano-manc": ex("Press Plano con Mancuernas", "dumbbell", "chest", ["triceps", "front-delts"], compound=True, mult=2),
    "press-inclinado-manc": ex("Press Inclinado con Mancuernas", "dumbbell", "chest", ["triceps", "front-delts"], compound=True, mult=2),
    "peck-deck": ex("Aperturas Peck Deck", "machine", "chest"),
    "press-hombros-manc": ex("Press de Hombros con Mancuernas", "dumbbell", "front-delts", ["triceps", "side-delts"], compound=True, mult=2),
    "vuelos-lat-manc": ex("Vuelos Laterales con Mancuernas", "dumbbell", "side-delts", mult=2),
    "ext-triceps-polea": ex("Extensión de Tríceps en Polea", "cable", "triceps"),
    "ext-triceps-cabeza": ex("Extensión de Tríceps Sobre Cabeza en Polea", "cable", "triceps"),
    "flexiones-fallo": ex("Flexiones al Fallo", "bodyweight", None, kind="max"),
    "crunch-polea": ex("Crunch en Polea", "cable", "abs"),
    "elev-piernas": ex("Elevación de Piernas Tumbado", "heels", "abs"),
    "dominadas-neutro": ex("Dominadas Agarre Neutro", "bodyload", "lats", ["biceps", "mid-back"], compound=True),
    "remo-barra": ex("Remo con Barra de Pie", "barbell", "mid-back", ["lats", "biceps", "rear-delts"], compound=True),
    "remo-maq-pecho": ex("Remo en Máquina con Pecho Apoyado", "machine", "mid-back", ["lats", "biceps", "rear-delts"], compound=True),
    "pull-over": ex("Pull Over", "cable", "lats"),
    "peck-deck-inverso": ex("Peck Deck Inverso", "machine", "rear-delts"),
    "vuelos-lat-polea": ex("Vuelos Laterales en Polea", "cable", "side-delts", uni=True, mult=2),
    "curl-inclinado": ex("Curl Inclinado con Mancuernas", "dumbbell", "biceps", mult=2),
    "curl-barra": ex("Curl de Bíceps con Barra EZ", "ez", "biceps"),
    "curl-mancuerna": ex("Curl de Bíceps con Mancuerna", "dumbbell", "biceps", mult=2),
    "curl-inverso-ez": ex("Curl Inverso con Barra EZ", "ez", "forearms"),
    "paseo-granjero": ex("Paseo del Granjero", "dumbbell", "forearms", kind="distance", mult=0),
    "bulgara-manc": ex("Sentadilla Búlgara con Mancuernas", "dumbbell", "quads", ["glutes"], compound=True, uni=True, mult=4),
    "prensa": ex("Prensa de Piernas", "legpress", "quads", ["glutes"], compound=True),
    "ext-cuadriceps": ex("Extensión de Cuádriceps en Máquina", "machine", "quads"),
    "curl-femoral": ex("Curl Femoral en Máquina", "machine", "hamstrings"),
    "aductores": ex("Máquina de Aductores", "machine", "adductors"),
    "abductores": ex("Máquina de Abductores", "machine", "glute-med"),
    "talones-pie": ex("Elevación de Talones de Pie", "machine", "calves"),
    "talones-prensa": ex("Elevación de Talones en la Prensa", "legpress", "calves"),
    "fondos-pecho": ex("Fondos de Pecho en Paralelas", "bodyload", "chest", ["triceps", "front-delts"], compound=True),
    "press-inclinado-maq": ex("Press de Pecho Inclinado en Máquina", "machine", "chest", ["triceps", "front-delts"], compound=True),
    "cruce-poleas-bajo": ex("Cruce de Poleas Bajo a Alto", "cable", "chest", ["front-delts"], uni=True, mult=2),
    "jalon-cerrado": ex("Jalón al Pecho Agarre Cerrado", "machine", "lats", ["biceps", "mid-back"], compound=True),
    "jalon-supino": ex("Jalón Supino en Máquina", "machine", "lats", ["biceps", "mid-back"], compound=True),
    "remo-t": ex("Remo en T", "tbar", "mid-back", ["lats", "biceps", "rear-delts"], compound=True),
    "remo-manc": ex("Remo con Mancuerna a Un Brazo", "dumbbell", "mid-back", ["lats", "biceps", "rear-delts"], compound=True, uni=True, mult=2),
    "vuelo-post-polea": ex("Vuelo Posterior en Polea a un Brazo", "cable", "rear-delts", uni=True, mult=2),
    "predicador-ez": ex("Curl Predicador con Barra EZ", "ez", "biceps"),
    "predicador-recta": ex("Curl Predicador con Barra Recta", "barbell", "biceps"),
    "curl-martillo": ex("Curl Martillo con Mancuernas", "dumbbell", "biceps", ["forearms"], mult=2),
    "rompecraneos-ez": ex("Rompecráneos con Barra EZ en Banco Inclinado", "ez", "triceps"),
    "curl-muneca": ex("Curl de Muñeca", "dumbbell", "forearms", mult=2),
    "ext-muneca": ex("Extensión de Muñeca con Mancuerna", "dumbbell", "forearms", uni=True, mult=2),
    "rockies": ex("Rockies con Peso", "dumbbell", "abs"),
    "estocada-inversa": ex("Estocada Inversa con Mancuernas", "dumbbell", "quads", ["glutes"], compound=True, uni=True, mult=4),
    "prensa-pies-altos": ex("Prensa de Piernas Pies Altos", "legpress", "quads", ["glutes", "hamstrings"], compound=True),
    "talones-sentado": ex("Elevación de Talones Sentado", "machine", "calves"),
    "plancha-lateral": ex("Plancha Lateral", "bodyweight", "obliques", kind="time", uni=True, mult=0),
}

# Spreadsheet name (start of the cell) -> exercise id, then its alternatives.
# Longer names go first so "Prensa de Piernas (pies altos" wins over "Prensa de Piernas".
SHEET_NAMES = [
    ("Press Plano con Mancuernas", ["press-plano-manc"]),
    ("Press Inclinado con Mancuernas", ["press-inclinado-manc"]),
    ("Aperturas Peck Deck", ["peck-deck"]),
    ("Press de Hombros con Mancuernas", ["press-hombros-manc"]),
    ("Vuelos Laterales con Mancuernas", ["vuelos-lat-manc"]),
    ("Extensión de Tríceps en Polea", ["ext-triceps-polea"]),
    ("Extensión de Tríceps Sobre Cabeza en Polea", ["ext-triceps-cabeza"]),
    ("Flexiones al Fallo", ["flexiones-fallo"]),
    ("Crunch en Polea", ["crunch-polea"]),
    ("Elevación de Piernas Tumbado", ["elev-piernas"]),
    ("Dominadas Agarre Neutro", ["dominadas-neutro"]),
    ("Remo con barra de Pie", ["remo-barra"]),
    ("Remo en Máquina con Pecho Apoyado", ["remo-maq-pecho"]),
    ("Pull Over", ["pull-over"]),
    ("Peck Deck Inverso", ["peck-deck-inverso"]),
    ("Vuelos Laterales en Polea", ["vuelos-lat-polea"]),
    ("Curl Inclinado con Mancuernas", ["curl-inclinado"]),
    ("Curl de Bíceps con Barra/Mancuerna", ["curl-barra", "curl-mancuerna"]),
    ("Curl Inverso con Barra EZ", ["curl-inverso-ez"]),
    ("Paseo del Granjero", ["paseo-granjero"]),
    ("Sentadilla Búlgara con Mancuernas", ["bulgara-manc"]),
    ("Prensa de Piernas (pies altos", ["prensa-pies-altos"]),
    ("Prensa de Piernas", ["prensa"]),
    ("Extensión de Cuádriceps en Máquina", ["ext-cuadriceps"]),
    ("Curl Femoral en Máquina", ["curl-femoral"]),
    ("Máquina de Aductores", ["aductores"]),
    ("Máquina de Abductores", ["abductores"]),
    ("Elevación de Talones (de pie", ["talones-pie", "talones-prensa"]),
    ("Elevación de Talones (sentado", ["talones-sentado", "talones-prensa"]),
    ("Fondos de Pecho en Paralelas", ["fondos-pecho"]),
    ("Press de Pecho Inclinado en Máquina", ["press-inclinado-maq", "cruce-poleas-bajo"]),
    ("Jalón al Pecho Agarre Cerrado", ["jalon-cerrado"]),
    ("Jalón Supino en Máquina", ["jalon-supino"]),
    ("Remo en T / Remo con Mancuerna a Un Brazo", ["remo-t", "remo-manc"]),
    ("Vuelo Posterior en Polea a un Brazo", ["vuelo-post-polea"]),
    ("Curl Predicador con Barra", ["predicador-ez", "predicador-recta"]),
    ("Curl Martillo con Mancuernas", ["curl-martillo"]),
    ("Rompecráneos con Barra EZ", ["rompecraneos-ez"]),
    ("Curl de Muñeca", ["curl-muneca"]),
    ("Extensión de Muñeca con Mancuernas", ["ext-muneca"]),
    ("Rockies con Peso", ["rockies"]),
    ("Estocada Inversa con Mancuernas", ["estocada-inversa"]),
    ("Plancha Lateral", ["plancha-lateral"]),
]

DAY_NAMES = ["Empuje", "Tirón", "Piernas A", "La Armadura", "Piernas B"]
WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"]
PHASES = ["full", "full", "full", "full", "deload"]
# A different bottom gives a slot its own progression: Día 5 uses a lighter weight than Día 3.
OWN_BOTTOM = {"d5-4": 13}
# Warm-up sets (shown as W): the exercises named under "Series de aproximación" in the
# spreadsheet. Check this when the routine changes. They replace that line of the warm-up.
WARM = {"d1-1", "d2-2", "d3-1", "d3-2", "d4-1", "d5-1", "d5-2"}
WARM_SETS = [dict(pct=50, reps=10)]
SINGLE_REPS = {8: 6, 10: 8, 12: 10, 15: 12, 20: 15}  # one number -> bottom of its range
HISTORY_NOTE = re.compile(r"^(Viene de tu|Sube de|Movido del|Baja de|Reemplaza|Segunda vez|Rango 8-10|Ejercicio final)")


def read_sheets(path):
    z = zipfile.ZipFile(path)
    shared = ["".join(t.text or "" for t in si.iter(M + "t"))
              for si in ET.fromstring(z.read("xl/sharedStrings.xml")).iter(M + "si")]
    sheets = []
    n = 1
    while f"xl/worksheets/sheet{n}.xml" in z.namelist():
        rows = []
        for row in ET.fromstring(z.read(f"xl/worksheets/sheet{n}.xml")).iter(M + "row"):
            cells = {}
            for c in row.iter(M + "c"):
                v = c.find(M + "v")
                if c.get("t") == "s" and v is not None:
                    cells[c.get("r")[0]] = shared[int(v.text)]
                elif c.get("t") == "inlineStr":
                    cells[c.get("r")[0]] = "".join(x.text or "" for x in c.iter(M + "t"))
            rows.append(cells)
        sheets.append(rows)
        n += 1
    return sheets


def clean_note(note):
    note = re.sub(r"^RPE [\d-]+( \(última [\d-]+\))?", "", note).strip(" ,.—")
    parts = [p.strip(" .") for chunk in note.split(" — ") for p in re.split(r"(?<=[^\d])\. ", chunk)]
    parts = [p[0].upper() + p[1:] for p in parts if p and not HISTORY_NOTE.match(p)]
    return ". ".join(parts)


def parse_slot(day, index, cells, optional, block_rpe):
    name, reps_text, rest_text, note = (cells.get(k, "") for k in "ABCD")
    ids = next((ids for prefix, ids in SHEET_NAMES if name.startswith(prefix)), None)
    if ids is None:
        sys.exit(f"Day {day}: '{name}' has no line in SHEET_NAMES / EXERCISES")
    kind = EXERCISES[ids[0]]["kind"]
    sets = int(reps_text.split()[0])
    lo = hi = None
    if kind == "time":
        m, s = re.search(r"(\d+):(\d+)", reps_text).groups()
        lo = hi = int(m) * 60 + int(s)
    elif kind != "max":
        m = re.search(r"x (\d+)(?:-(\d+))?", reps_text)
        hi = int(m[2] or m[1])
        lo = int(m[1]) if m[2] else SINGLE_REPS[hi]
    lo = OWN_BOTTOM.get(f"d{day}-{index}", lo)
    m = re.search(r"RPE (\d+)(?:-(\d+))?(?: \(última \d+-(\d+)\))?", note)
    rpe = [int(m[1]), int(m[2] or m[1])] if m else list(block_rpe or []) or None
    if kind in ("time", "max"):
        rpe = None
    last = int(m[3]) if m and m[3] else (rpe[1] if rpe else None)
    m = re.match(r"(\d+):(\d+)", rest_text)
    slot = dict(id=f"d{day}-{index}", ex=ids[0], alts=ids[1:], sets=sets, lo=lo, hi=hi,
                goal=reps_text, rpe=rpe, rpeLast=last, rest=int(m[1]) * 60 + int(m[2]) if m else 0,
                note=clean_note(note), optional=optional)
    if slot["id"] in WARM:
        slot["warm"] = WARM_SETS
    return slot


def main():
    path, version, start = sys.argv[1], int(sys.argv[2]), sys.argv[3]
    sheets = read_sheets(path)
    days = []
    for d in range(1, 6):
        slots, optional, block_rpe = [], False, None
        for cells in sheets[d]:
            a, b = cells.get("A", ""), cells.get("B", "")
            if a.startswith("BLOQUE"):
                optional = "OPCIONAL" in a
                m = re.search(r"RPE (\d+)-(\d+)", a)
                block_rpe = [int(m[1]), int(m[2])] if m else None
            elif re.match(r"\d", b):
                slots.append(parse_slot(d, len(slots) + 1, cells, optional, block_rpe))
        weekday = WEEKDAYS.index(re.search(r"\((\w+)\)", sheets[d][0]["A"])[1])
        stretch = {"warmup": [], "cooldown": []}
        for cells in sheets[6]:
            if cells.get("A", "").startswith(f"Día {d} "):
                when = cells["B"]
                key = "warmup" if when.startswith("Antes") else "cooldown" if when.startswith("Después") else None
                if key and cells["C"] != "Series de aproximación":
                    stretch[key].append(dict(name=cells["C"], dose=cells["D"]))
        days.append(dict(id=f"d{d}", number=d, name=DAY_NAMES[d - 1], weekday=weekday, slots=slots, **stretch))
    routine = dict(version=version, name="Estética e hipertrofia", block=dict(start=start, phases=PHASES),
                   exercises=EXERCISES, days=days)
    out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "carga-routine.json")
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        json.dump(routine, f, ensure_ascii=False, indent=1)
    for day in days:
        print(f"Day {day['number']} {day['name']}: {len(day['slots'])} exercises, "
              f"{len(day['warmup'])} warm-up, {len(day['cooldown'])} stretches")
        for s in day["slots"]:
            print(f"  {s['ex']:<22} {s['sets']}x{s['lo']}-{s['hi']} rpe {s['rpe']} last {s['rpeLast']} "
                  f"rest {s['rest']}{' optional' if s['optional'] else ''} | {s['note']}")
    print(f"{out}\nLoad it in Settings, New routine, Load a routine file.")


main()
