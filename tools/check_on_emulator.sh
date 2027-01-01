#!/usr/bin/env bash
# Installs the app on a running emulator, opens it, waits until the screens are up and runs the tests that need real Android.
# Leaves a screenshot and the log in emulator/. Usage: bash tools/check_on_emulator.sh <apk> <test apk>
set -eu
mkdir -p emulator
result=0
adb install -r "$1"
adb logcat -c
adb shell am start -W -n io.github.japhesteguy.carga.test/io.github.japhesteguy.carga.MainActivity
opened=1
for _ in $(seq 60); do
  if adb logcat -d -s Carga:I | grep -q CargaReady; then opened=0; break; fi
  sleep 1
done
sleep 2
adb exec-out screencap -p > emulator/screen.png
adb install -r "$2"
adb shell am instrument -w io.github.japhesteguy.carga.test.test/androidx.test.runner.AndroidJUnitRunner | tee emulator/tests.txt
adb logcat -d > emulator/log.txt
grep -q '^OK (' emulator/tests.txt || { echo "The tests on the emulator failed."; result=1; }
[ "$opened" = 0 ] || { echo "The screens didn't open in 60 seconds."; result=1; }
exit "$result"
