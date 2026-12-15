# 在 JVM 執行 CliRemovalTest；tools\shim 是簡易 org.json 替身，只供測試，不會打進 APK。
$ErrorActionPreference = 'Stop'
$jdk = 'C:\Program Files\Microsoft\jdk-17.0.21.102-hotspot\bin'
$out = Join-Path ([IO.Path]::GetTempPath()) 'nynex-cli-removal-test'
if (Test-Path $out) { Remove-Item -Recurse -Force $out }
New-Item -ItemType Directory -Force $out | Out-Null
$shim = Get-ChildItem -Recurse (Join-Path $PSScriptRoot 'shim') -Filter *.java | ForEach-Object FullName
$src = Join-Path $PSScriptRoot '..\app\src\main\java\ai\nynex\mobile\CliRemoval.java'
& "$jdk\javac.exe" -encoding UTF-8 -d $out @($shim) $src (Join-Path $PSScriptRoot 'CliRemovalTest.java')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& "$jdk\java.exe" -ea -cp $out ai.nynex.mobile.CliRemovalTest
exit $LASTEXITCODE
