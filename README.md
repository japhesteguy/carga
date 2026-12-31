# Carga

A home-screen web app for logging workouts, with automatic progressive overload.
Plain HTML, CSS and JavaScript: no build step, no account, no server. Data stays on the phone.

## Install on iPhone

1. Open the site in Safari.
2. Tap Share, then **Add to Home Screen**.
3. Open it from the new icon **before** logging anything: Safari and the installed app keep separate data.

## Change the routine

- Small changes: Routine tab in the app.
- New block: `py tools/build_routine.py "<routine.xlsx>" <version> <start date, YYYY-MM-DD>`, using a higher version number each time.

After any change to the files, raise `VERSION` in `sw.js`. Installed phones then offer an update.

## Work on it

- `py tools/serve.py`, then open http://localhost:8765
- Tests: http://localhost:8765/tests/index.html (progression rules)
- `tests/flow.js` uses the whole app like a person would. It erases the data of the browser it runs in.
