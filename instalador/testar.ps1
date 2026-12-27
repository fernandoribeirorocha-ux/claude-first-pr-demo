# Instala, usa, reinstala por cima e desinstala, como o cliente faria. Só para máquina de teste.
$ErrorActionPreference = 'Stop'
$exe = "$PSScriptRoot\Output\Instalar-Grafica.exe"
$app = "$env:LOCALAPPDATA\Programs\GraficaWhatsApp"; $dados = "$env:LOCALAPPDATA\GraficaWhatsApp"
$senha = 'senha-de-teste-ci'
function Confirmar($ok, $texto) { if (-not $ok) { throw "FALHOU: $texto" }; "ok: $texto" }
function Instalar { $p = Start-Process $exe '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART' -Wait -PassThru
  Confirmar ($p.ExitCode -eq 0) 'instalador terminou sem erro' }
function Abrir($atalho) {
  Start-Process $atalho
  foreach ($i in 1..60) {
    try { $x = Get-Content "$dados\execucao.json" -Raw | ConvertFrom-Json
      if ((Invoke-WebRequest "http://127.0.0.1:$($x.porta)/saude" -UseBasicParsing).Content -eq 'grafica-ok') { return "http://127.0.0.1:$($x.porta)" }
    } catch { }
    Start-Sleep -Milliseconds 500
  }
  if (Test-Path "$dados\programa.log") { Get-Content "$dados\programa.log" }
  throw 'FALHOU: o painel não abriu'
}
function Processos { @(Get-Process pythonw -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$app*" }) }
try {
Instalar
$mesa = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Gráfica.lnk'
$inicio = Join-Path ([Environment]::GetFolderPath('Startup')) 'Gráfica.lnk'
Confirmar (Test-Path $mesa) 'atalho na área de trabalho'
Confirmar (Test-Path $inicio) 'início com o Windows'
$u = Abrir $inicio
Confirmar $true "painel aberto em $u"
$r = Invoke-WebRequest "$u/" -SessionVariable s
Confirmar ($r.Content -match 'Vamos configurar') 'primeiro acesso'
$r = Invoke-WebRequest "$u/primeiro-acesso" -Method Post -WebSession $s -Body @{ nome = 'Grafica Teste'; pix = ''; horario = '8h'; login = 'dono'; senha = $senha; repetir = $senha }
Confirmar ($r.Content -match 'Tudo pronto') 'gestor criado'
$r = Invoke-WebRequest "$u/simulador" -Method Post -WebSession $s -Body @{ fone = '5511999990001'; texto = 'oi' }
Confirmar ($r.Content -match 'Banner em lona') 'robô respondeu'
Invoke-WebRequest "$u/simulador" -Method Post -WebSession $s -Body @{ fone = '5511999990001'; texto = 'Banner em lona' } | Out-Null
$r = Invoke-WebRequest "$u/simulador" -Method Post -WebSession $s -Body @{ fone = '5511999990001'; texto = '100x80, 2' }
Confirmar ($r.Content -match '117,06') 'orçamento calculado'
Confirmar ((Get-ChildItem "$dados\copias\*.db").Count -eq 1) 'cópia de segurança criada'
Start-Process $inicio; Start-Sleep 4
Confirmar ((Processos).Count -eq 1) 'segundo clique não duplica'
$antes = (Get-Content "$dados\execucao.json" -Raw | ConvertFrom-Json).chave
Invoke-WebRequest "$u/configuracoes/rede" -Method Post -WebSession $s -Body @{ rede = '1' } | Out-Null
foreach ($i in 1..60) { Start-Sleep -Milliseconds 500
  try { if ((Get-Content "$dados\execucao.json" -Raw | ConvertFrom-Json).chave -ne $antes) { break } } catch { } }
$r = Invoke-WebRequest "$u/configuracoes" -WebSession $s
Confirmar ($r.Content -match '<b>(http://[\d.]+:\d+)</b>') 'uso em rede liberado na mesma porta'
Confirmar ((Invoke-WebRequest "$($Matches[1])/saude").Content -eq 'grafica-ok') 'painel responde pelo endereço da rede'
Confirmar ((Processos).Count -eq 1) 'reinício não duplica'
Instalar
$u = Abrir $inicio
$r = Invoke-WebRequest "$u/entrar" -Method Post -SessionVariable s2 -Body @{ login = 'dono'; senha = $senha }
Confirmar ($r.Content -match 'Banner em lona') 'dados mantidos após atualizar'
$p = Start-Process "$app\unins000.exe" '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART' -Wait -PassThru
Start-Sleep 5
Confirmar ((Processos).Count -eq 0) 'programa encerrado ao desinstalar'
Confirmar (-not (Test-Path "$app\python")) 'programa removido'
Confirmar (-not (Test-Path $mesa)) 'atalho removido'
Confirmar (Test-Path "$dados\grafica.db") 'dados preservados ao desinstalar'
} catch { if (Test-Path "$dados\programa.log") { Get-Content "$dados\programa.log" -Tail 60 }; throw }
