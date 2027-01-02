# Runs Gradle on the Android app with the tools in an "android-tools" folder, on drive D or in %USERPROFILE%.
# Example: powershell -ExecutionPolicy Bypass -File tools/android.ps1 testReleaseUnitTest assembleRelease
$tools = 'D:\android-tools', (Join-Path $env:USERPROFILE 'android-tools') | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $tools) { Write-Error 'No android-tools folder found.'; exit 1 }
$env:JAVA_HOME = Join-Path $tools 'jdk'
$env:ANDROID_HOME = Join-Path $tools 'sdk'
$env:GRADLE_USER_HOME = Join-Path $tools 'gradle-home'
& (Join-Path $tools 'gradle\bin\gradle.bat') -p (Join-Path $PSScriptRoot '..\android') --console=plain @args
exit $LASTEXITCODE
