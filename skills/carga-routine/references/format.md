# Draft format and special cases

Contents: [Routine](#routine) · [Slots](#slots) · [Warm-up sets](#warm-up-sets) · [New exercises](#new-exercises) · [Starting weights](#starting-weights) · [Plans that don't fit directly](#plans-that-dont-fit-directly) · [The final file](#the-final-file)

## Routine

| Field | Meaning |
|---|---|
| `name` | Name of the routine |
| `lang` | `en` or `es`: which catalogue names to use |
| `start` | `YYYY-MM-DD`. Training weeks begin on this weekday |
| `phases` | One word per week: `full`, `deload` or `calibration` |
| `gym` | `{ "dial": true, "cableShuffled": true }`, only if they apply. Leave out otherwise |
| `exercises` | New exercises, or changes to catalogue ones such as the name |
| `days` | One to seven days, in order |

**Phases.** `full` is the plan as written. `deload` halves the sets, asks for RPE 6 and doesn't change future weights. `calibration` is for finding weights: one set less on exercises with 4 or more sets, and RPE 7. After the last week the app carries on with full weeks.

**Gym.** `dial`: weight machines have a small dial that adds 1.1, 2.3 or 3.4 kg. `cableShuffled`: the labels on the cable stack are out of order from the 6th plate. Both are unusual, and wrong settings give wrong weights, so the script turns them off unless the draft says otherwise.

## Slots

A slot is one exercise on one day.

| Field | Meaning |
|---|---|
| `ex` | Exercise id |
| `sets` | 1 to 12 |
| `reps` | `"8-10"`, `"12"`, `"45 s"`, `"1:00"`, `"30-40 m"` or `"max"`. It must suit the exercise's `kind` |
| `rpe` | `"8"` or `"8-9"`: the highest effort allowed. `null` for no effort rating |
| `rir` | Reps in reserve, instead of `rpe`. RIR 2 is RPE 8 |
| `rpeLast` | Highest effort on the last set, if it differs |
| `rest` | `"1:30"` or seconds, up to 15 minutes |
| `note` | Technique cues, shown during the workout |
| `optional` | `true` if it can be skipped |
| `alts` | Ids the person can choose instead |
| `start` | Weight for the first session, see below |
| `warm` | Warm-up sets, see below |

**Why one rep number becomes a range.** The app adds reps first and then weight, so it needs room to move. The script turns 12 into 10–12, 15 into 12–15, and 5 into 4–5. To set the range yourself, write it: `"5-5"`.

**Same exercise, same range.** These share one progression across days, which is usually right. Don't put the same exercise with the same range twice on one day: the app would count it as two sessions and raise the weight too early. Join the sets, or give the two different ranges.

## Warm-up sets

`warm` is a number of sets from 0 to 4, or a list of `[percent of the working weight, reps]` when the plan says how:

| `warm` | Sets |
|---|---|
| `1` | 50% x 10 |
| `2` | 50% x 10, 70% x 5 |
| `3` | 40% x 10, 60% x 6, 80% x 3 |
| `4` | 40% x 10, 55% x 6, 70% x 4, 85% x 2 |
| `[[50, 8], [75, 3]]` | 50% x 8, 75% x 3 |

- "1-2 warm-up sets" is `1`. They can add another during the workout.
- The app works out the weight from that day's working weight, rounded down to one the gym has. If the plan gives warm-up weights in kg or lb, turn them into percentages of the working weight. If that isn't known, use the number of sets and put the weights in the note.
- **Empty bar:** 0% on a `barbell` or `ez` exercise gives the bar alone. "1 x 8 with the empty bar, then 50% x 5 and 70% x 3" is `[[0, 8], [50, 5], [70, 3]]`. Keep it out of the note, so it gets logged like the others.
- A set of the same movement with no bar at all can't be a warm-up set of a barbell exercise. Put it in the day's `warmup`, or in the note when it isn't the first exercise.
- With no starting weight, the app asks for the working weight the first time and works out the warm-up from it.
- On bodyweight exercises a warm-up set has no added weight, or more help if the machine helps.
- Only exercises of kind `load` can have them. They have no RPE, rest at most 1 minute, and don't count towards progression, records, sets or volume.

## New exercises

Add it under `exercises` with a new id in lowercase letters, numbers and hyphens:

```json
"landmine-press": {
  "name": "Landmine press", "equip": "tbar", "kind": "load",
  "primary": "front-delts", "secondary": ["triceps", "chest"],
  "compound": true, "uni": true, "mult": 2
}
```

| Field | Values |
|---|---|
| `equip` | See the next table |
| `kind` | `load` (weight and reps), `time` (seconds), `distance` (weight and metres), `max` (reps to failure, no weight) |
| `primary`, `secondary` | `chest` `lats` `mid-back` `front-delts` `side-delts` `rear-delts` `biceps` `triceps` `forearms` `abs` `obliques` `quads` `hamstrings` `glutes` `glute-med` `adductors` `calves`. `primary` may be `null` |
| `compound` | `true` if several joints do the work |
| `uni` | `true` if one arm or leg works at a time |
| `mult` | How many times the written weight is lifted per rep: 1 for a bar, stack or single dumbbell, 2 for two dumbbells. Double it if `uni`. 0 for `time` and `distance` |

There are no entries for traps, neck or lower back. Use `mid-back` for traps and `glutes` or `hamstrings` for lower back work, and say so.

| `equip` | Use for | How weight is counted |
|---|---|---|
| `dumbbell` | Dumbbells, kettlebells | One of them |
| `barbell` | Olympic and trap bars | Total, bar included |
| `ez` | EZ bar | Total, bar included |
| `tbar` | T-bar, landmine | Plates only |
| `legpress` | Leg press, hack squat, Smith machine, other plate-loaded machines | Plates only, both sides |
| `machine` | Machines with a weight stack | The stack |
| `cable` | Cable stations | The stack |
| `bodyload` | Pull-ups, dips, push-ups and other bodyweight exercises that can take weight | 0 is bodyweight, 10 is 10 kg added, -14 is 14 kg of help |
| `heels` | Lying leg raises, with an optional dumbbell between the feet | 0 is bodyweight |
| `bodyweight` | Only with `time` or `max` | No weight |

A bodyweight exercise with a rep count is `bodyload`, never `bodyweight`, or the app will keep asking for a weight.

## Starting weights

Add `start` only when the person gives a weight they use now. At the start of the block it takes the place of whatever the app had worked out from their history, so never fill it with a guess. The forms are `{ "w": 60 }`, `{ "w": "135 lb" }` and, with the first target, `{ "w": 60, "reps": 8 }`. Without `reps`, the target is the number in the plan, or the bottom of its range. The app uses it for the first session and then goes by what was logged.

Count it the way the equipment table says. People often write a barbell weight without the bar, or the sum of two dumbbells, so ask if it isn't clear: that mistake doubles or halves what they lift.

The app works in kg. The script converts weights written with `lb`.

## Plans that don't fit directly

Tell the person about each of these, in a few words.

| In the plan | What to write |
|---|---|
| Superset or circuit | Separate slots in order, each with a note: "Superset with lateral raises". The app shows one exercise at a time |
| Ramp-up sets to one top set (60, 80, then 100 kg x 5) | The lighter ones in `warm`, the top set in `sets` |
| Pyramid (12, 10, 8) | One slot with the full range, `"8-12"`, and the scheme in the note. The app only raises the weight when every set uses the same one |
| Top set and back-off sets | Two slots of the same exercise with different ranges. Each gets its own progression |
| Different sets or reps each week | The first week as written, with the later weeks in the note. They can load a new file when it changes |
| A/B weeks (A B A, then B A B) | Three days: A, B, A. In the second week they start whichever is next from the carousel |
| More than 7 different days | The app works in weeks. Ask which days to keep |
| Percentage of a max | If they give the max, work out a `start` weight. Put the percentage in the note |
| Sets to failure, AMRAP | Without weight, a `max` exercise such as `flexiones-fallo`. With weight, a normal range with `"rpeLast": 10` |
| Drop sets, rest-pause, tempo | A note |
| Cardio up to 10 minutes | An exercise of kind `time`, equipment `bodyweight` |
| Longer cardio | An item in `warmup` or `cooldown`: `["Bike", "20 min easy"]` |
| Resistance bands | `bodyload` with `"start": { "w": 0 }` and the band in the note. They should ignore suggestions to add weight and use a harder band |

## The final file

The script writes it, so you only need this to read one: `version`, `name`, `block` (`start`, `phases`), `exercises` by id, and `days` with `slots`, `warmup` and `cooldown`. Weekdays are numbers with Sunday as 0. Rest is in seconds. `version` is the date as a number: when two phones are joined with a backup, the routine with the higher one stays.

To check a file made elsewhere:

```bash
python scripts/routine.py check file.json
```
