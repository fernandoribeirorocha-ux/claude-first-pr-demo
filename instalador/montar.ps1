# Monta instalador\Output\Instalar-Grafica.exe. Requer Windows e Python 3.13 com pip.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$aqui = $PSScriptRoot; $raiz = Split-Path $aqui; $m = "$aqui\montagem"
$python = '3.13.17'; $inno = '6.7.3'
if (Test-Path $m) { Remove-Item $m -Recurse -Force }
New-Item -ItemType Directory $m | Out-Null
foreach ($p in @(@('python', $python), @('tools.innosetup', $inno))) {
  $url = "https://api.nuget.org/v3-flatcontainer/$($p[0])/$($p[1])/$($p[0]).$($p[1]).nupkg"
  Invoke-WebRequest $url -OutFile "$m\$($p[0]).zip"
  Expand-Archive "$m\$($p[0]).zip" "$m\nuget-$($p[0])"
}
Move-Item "$m\nuget-python\tools" "$m\python"
$lib = "$m\python\Lib"
foreach ($d in 'test', 'idlelib', 'tkinter', 'turtledemo', 'ensurepip', 'site-packages') {
  if (Test-Path "$lib\$d") { Remove-Item "$lib\$d" -Recurse -Force }
}
python -m pip install --disable-pip-version-check --only-binary ':all:' --python-version 3.13 `
  --platform win_amd64 --target "$lib\site-packages" -r "$raiz\requirements.txt" -c "$aqui\versoes.txt"
Copy-Item "$raiz\grafica" "$lib\site-packages\grafica" -Recurse
Get-ChildItem $m\python -Recurse -Directory -Filter __pycache__ | Remove-Item -Recurse -Force
$iscc = (Get-ChildItem "$m\nuget-tools.innosetup" -Recurse -Filter ISCC.exe)[0].FullName
& $iscc /Qp "$aqui\grafica.iss"
Get-Item "$aqui\Output\Instalar-Grafica.exe" | Select-Object Name, Length
