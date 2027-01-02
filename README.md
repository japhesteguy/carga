# Carga

A home-screen web app for logging workouts, with automatic progressive overload.
Plain HTML, CSS and JavaScript: no build step, no account, no server. Data stays on the phone.

The AI part is adding your routine. The next weights come from fixed rules.

## Install on iPhone

1. Open the site in Safari.
2. Tap Share, then **Add to Home Screen**.
3. Open it from the new icon **before** logging anything: Safari and the installed app keep separate data.

## First use

Carga comes without a routine. The first time, it asks about your gym (bars, plates, machines) and then for your routine. Every step can be skipped and changed later in Settings.

- **Use an AI chat:** copy the instructions, paste them in Claude, ChatGPT or another chat with a photo, file or text of your routine, and paste its answer back. Carga checks it and shows it before saving anything. The instructions hold the exercise list and the format, never your workouts.
- **Build it here:** choose your days, then add exercises.
- **Load a routine file**, if someone sent you one.

Coming from another phone? Choose **I have a Carga backup** on the first screen.

## Android test app

The same screens inside an Android app, in `android/`. It saves a copy of the data by itself in Download/Carga on the phone.

1. On the phone, open https://github.com/japhesteguy/carga/releases/tag/test-build and download `carga-test.apk`.
2. Open it and allow the installation.
3. To bring your workouts: **Back up now** on the old phone, then **I have a Carga backup** on the first screen here.

GitHub builds it after each push (`.github/workflows/android.yml`). Install new versions over the old one: deleting the app deletes its data, but not the copies.

## Change the routine

- Small changes: Routine tab in the app.
- New block: `py tools/build_routine.py "<routine.xlsx>" <version> <start date, YYYY-MM-DD>`, using a higher version number each time. It writes `carga-routine.json`, which stays out of GitHub. Load it in Settings, New routine, **Load a routine file**.

- Anyone else's routine: the Claude skill in `skills/carga-routine` turns a photo, spreadsheet or text into a routine file. Load it the same way.

Warm-up sets show as a yellow W above set 1 and never count towards progression, records or volume. Change how many in Routine, on each exercise. While training, touch the W or the number of a set to make it a warm-up, a normal set or a failure set. Failure sets show a red F, are saved with RPE 10 and count like any other set. Swipe a set to the left to delete it. For a new block, check `WARM` in `tools/build_routine.py`.

After any change to the files, raise `VERSION` in `sw.js`. Installed phones then offer an update.

## Exercises

`data/exercise-library.csv` has every exercise, with its Spanish and English names and a link to its GIF. To add one, put a row there with `status` set to `carga`, copy its first ten columns to `skills/carga-routine/references/exercises.csv`, and run `py tools/exercise_library.py`. It checks both lists and writes `data/exercises.json`, the one the app reads.

- GIFs belong to [AscendAPI (ExerciseDB)](https://oss.exercisedb.dev/docs): free for non-commercial apps, with credit, and [no copies may be kept](https://exercisedb.notion.site/ExerciseDB-API-Terms-of-Use-226983b728ca8090bf7be79564e4b356). So both apps load each one from their server when its exercise is on screen, and show a reload icon without internet. In the Android app that is the only address allowed: `MainActivity.kt` blocks the rest.
- Names of the exercises added from [wger](https://wger.de) are adapted from it, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0).

## Work on it

- `py tools/serve.py`, then open http://localhost:8765
- All browser tests: `py tools/run_tests.py`. It uses a hidden Chrome or Edge with an empty profile.
- Android build and tests: `powershell -ExecutionPolicy Bypass -File tools/android.ps1 testReleaseUnitTest assembleRelease`. The tools are in `D:\android-tools` or `%USERPROFILE%\android-tools`.
- Only the progression rules: http://localhost:8765/tests/index.html
- The rules for reading a routine live twice, in `js/draft.js` and in the skill's `routine.py`. `tests/drafts.json` runs against both: add every new case there.
- Tests of the routine skill: `py tests/skill_routine_test.py`. Run them after changing muscles, equipment or `tests/routine.json`, the routine the tests use.
- `tests/flow.js` uses the whole app like a person would. Run by hand, it erases the data of that browser.
