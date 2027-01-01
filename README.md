# Carga

A home-screen web app for logging workouts, with automatic progressive overload.
Plain HTML, CSS and JavaScript: no build step, no account, no server. Data stays on the phone.

## Install on iPhone

1. Open the site in Safari.
2. Tap Share, then **Add to Home Screen**.
3. Open it from the new icon **before** logging anything: Safari and the installed app keep separate data.

## Android test app

The same screens inside an Android app, in `android/`. It saves a copy of the data by itself in Download/Carga on the phone.

1. On the phone, open https://github.com/japhesteguy/carga/releases/tag/test-build and download `carga-test.apk`.
2. Open it and allow the installation.
3. To bring your workouts: **Back up now** on the old phone, then Settings, **Restore from a backup** here.

GitHub builds it after each push (`.github/workflows/android.yml`). Install new versions over the old one: deleting the app deletes its data, but not the copies.

## Change the routine

- Small changes: Routine tab in the app.
- New block: `py tools/build_routine.py "<routine.xlsx>" <version> <start date, YYYY-MM-DD>`, using a higher version number each time.

- Anyone else's routine: the Claude skill in `skills/carga-routine` turns a photo, spreadsheet or text into a routine file. Load it in Settings, **Load routine file**.

Warm-up sets show as a yellow W above set 1 and never count towards progression, records or volume. Change how many in Routine, on each exercise. For a new block, check `WARM` in `tools/build_routine.py`.

After any change to the files, raise `VERSION` in `sw.js`. Installed phones then offer an update.

## Work on it

- `py tools/serve.py`, then open http://localhost:8765
- All browser tests: `py tools/run_tests.py`. It uses a hidden Chrome or Edge with an empty profile.
- Android build and tests: `powershell -ExecutionPolicy Bypass -File tools/android.ps1 testReleaseUnitTest assembleRelease`. The tools are in `%USERPROFILE%\android-tools`.
- Only the progression rules: http://localhost:8765/tests/index.html
- Tests of the routine skill: `py tests/skill_routine_test.py`. Run them after changing muscles, equipment or `data/routine.json`.
- `tests/flow.js` uses the whole app like a person would. Run by hand, it erases the data of that browser.
