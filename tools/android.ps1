# Runs Gradle on the Android app with the tools in %USERPROFILE%\android-tools.
# Example: powershell -ExecutionPolicy Bypass -File tools/android.ps1 testReleaseUnitTest assembleRelease
$tools = Join-Path $env:USERPROFILE 'android-tools'
$env:JAVA_HOME = Join-Path $tools 'jdk'
$env:ANDROID_HOME = Join-Path $tools 'sdk'
$env:GRADLE_USER_HOME = Join-Path $tools 'gradle-home'
& (Join-Path $tools 'gradle\bin\gradle.bat') -p (Join-Path $PSScriptRoot '..\android') --console=plain @args
exit $LASTEXITCODE
