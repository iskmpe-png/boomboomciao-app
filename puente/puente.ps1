# Puente de impresión de etiquetas (Boom Boom Ciao)
# Se queda en el ordenador junto a la impresora: cada pocos segundos pide las etiquetas enviadas
# desde los móviles y las imprime. No necesita instalar nada: usa lo que ya trae Windows.
#   instalar.cmd          configura, deja el arranque automático y empieza
#   desinstalar.cmd       lo quita
param(
  [switch]$Instalar,
  [switch]$Desinstalar,
  [switch]$UnaVez,
  [string]$Codigo,
  [string]$Impresora,
  [string]$Carpeta = (Join-Path $env:LOCALAPPDATA 'PuenteEtiquetas'),
  [string]$AArchivo
)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.Drawing

$conf = Join-Path $Carpeta 'config.json'
$registro = Join-Path $Carpeta 'puente.log'
$arranque = Join-Path ([Environment]::GetFolderPath('Startup')) 'PuenteEtiquetas.cmd'

function Write-Registro([string]$t) {
  try {
    if ((Test-Path $registro) -and (Get-Item $registro).Length -gt 1MB) { Remove-Item $registro -Force }
    Add-Content -Path $registro -Value ('{0:yyyy-MM-dd HH:mm:ss}  {1}' -f (Get-Date), $t) -Encoding UTF8
  } catch {}
}

function Stop-PuenteEnMarcha {
  Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" |
    Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*PuenteEtiquetas*puente.ps1*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -Confirm:$false }
}

function Invoke-Nube($c, [string]$funcion, $datos) {
  $cuerpo = [Text.Encoding]::UTF8.GetBytes(($datos | ConvertTo-Json -Compress -Depth 5))
  Invoke-RestMethod -Method Post -Uri ($c.u.TrimEnd('/') + '/rest/v1/rpc/' + $funcion) -TimeoutSec 20 `
    -Headers @{ apikey = $c.k; Authorization = 'Bearer ' + $c.k } -ContentType 'application/json; charset=utf-8' -Body $cuerpo
}

function Get-EstadoImpresora([string]$nombre) {
  if (-not $nombre) { return 'sin_impresora' }
  $filtro = "Name = '" + $nombre.Replace('\', '\\').Replace("'", "\'") + "'"
  $p = Get-CimInstance Win32_Printer -Filter $filtro -ErrorAction SilentlyContinue
  if (-not $p) { return 'sin_impresora' }
  if ($p.DetectedErrorState -eq 4) { return 'sin_papel' }
  if ($p.WorkOffline -or $p.PrinterStatus -eq 7 -or $p.DetectedErrorState -eq 9) { return 'apagada' }
  return 'lista'
}

# Imprime la etiqueta ya dibujada por la app, a 51 x 26 mm, una hoja por copia
function Send-Etiqueta($datos, [string]$nombre, [string]$archivo) {
  $png = [string]$datos.png
  if (-not $png.StartsWith('data:image/png;base64,') -or $png.Length -gt 600000) { throw 'La etiqueta no trae imagen. Actualiza la app del móvil.' }
  $bytes = [Convert]::FromBase64String($png.Substring(22))
  $memoria = New-Object IO.MemoryStream(, $bytes)
  $imagen = [Drawing.Image]::FromStream($memoria)
  $doc = New-Object Drawing.Printing.PrintDocument
  try {
    $doc.PrinterSettings.PrinterName = $nombre
    if (-not $doc.PrinterSettings.IsValid) { throw "No encuentro la impresora «$nombre»." }
    if ($archivo) { $doc.PrinterSettings.PrintToFile = $true; $doc.PrinterSettings.PrintFileName = $archivo }
    $doc.DocumentName = 'Etiqueta'
    $doc.PrintController = New-Object Drawing.Printing.StandardPrintController
    # Medidas en centésimas de pulgada: 51 mm = 201 y 26 mm = 102
    $doc.DefaultPageSettings.PaperSize = New-Object Drawing.Printing.PaperSize('Etiqueta 51x26', 201, 102)
    $doc.DefaultPageSettings.Margins = New-Object Drawing.Printing.Margins(0, 0, 0, 0)
    $copias = 1
    if ($datos.copias) { $copias = [Math]::Min(50, [Math]::Max(1, [int]$datos.copias)) }
    $script:quedan = $copias
    $script:imagen = $imagen
    $doc.add_PrintPage({
      param($origen, $e)
      $e.Graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $e.Graphics.DrawImage($script:imagen, [single](-$e.PageSettings.HardMarginX), [single](-$e.PageSettings.HardMarginY), [single]201, [single]102)
      $script:quedan--
      $e.HasMorePages = $script:quedan -gt 0
    })
    $doc.Print()
  } finally {
    $doc.Dispose(); $imagen.Dispose(); $memoria.Dispose()
  }
}

if ($Desinstalar) {
  Stop-PuenteEnMarcha
  if (Test-Path $arranque) { Remove-Item $arranque -Force }
  if (Test-Path $conf) { Remove-Item $conf -Force }
  Write-Host 'Puente quitado de este ordenador. Quítalo también en la app (Etiquetas > Impresora).'
  return
}

if ($Instalar) {
  Write-Host ''
  Write-Host 'Puente de impresión de etiquetas' -ForegroundColor Cyan
  if (-not $Codigo) { $Codigo = Read-Host 'Pega aquí el código de conexión de la app y pulsa Intro' }
  try {
    $c = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Codigo.Trim())) | ConvertFrom-Json
    if (-not ($c.u -like 'https://*.supabase.co*') -or -not $c.k -or -not $c.c) { throw 'incompleto' }
  } catch {
    Write-Host 'Ese código no es válido. Cópialo entero desde la app y vuelve a ejecutar instalar.cmd.' -ForegroundColor Red
    return
  }
  $lista = @([Drawing.Printing.PrinterSettings]::InstalledPrinters)
  if (-not $Impresora) {
    $Impresora = $lista | Where-Object { $_ -match 'TD-4|Brother' } | Select-Object -First 1
    Write-Host ''
    for ($i = 0; $i -lt $lista.Count; $i++) { Write-Host ('  {0}. {1}' -f ($i + 1), $lista[$i]) }
    $pregunta = 'Número de la impresora de etiquetas'
    if ($Impresora) { $pregunta += " (Intro = $Impresora)" }
    $n = Read-Host $pregunta
    if ($n -match '^\d+$' -and [int]$n -ge 1 -and [int]$n -le $lista.Count) { $Impresora = $lista[[int]$n - 1] }
  }
  if ($lista -notcontains $Impresora) {
    Write-Host 'No hay ninguna impresora elegida. Instala primero el controlador de Brother y repite.' -ForegroundColor Red
    return
  }
  $r = Invoke-Nube $c 'puente_tomar' @{ p_clave = $c.c; p_estado = 'instalando' }
  if (-not $r.ok) {
    Write-Host 'La app no reconoce el código. Crea uno nuevo en Etiquetas > Impresora.' -ForegroundColor Red
    return
  }
  Stop-PuenteEnMarcha
  New-Item -ItemType Directory -Force $Carpeta | Out-Null
  @{ u = $c.u; k = $c.k; c = $c.c; impresora = $Impresora } | ConvertTo-Json | Set-Content -Path $conf -Encoding UTF8
  $destino = Join-Path $Carpeta 'puente.ps1'
  if ($PSCommandPath -ne $destino) { Copy-Item $PSCommandPath $destino -Force }
  $linea = '@start "" /min powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $destino + '"'
  Set-Content -Path $arranque -Value $linea -Encoding Default
  Start-Process powershell -WindowStyle Hidden -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $destino + '"')
  Write-Host ''
  Write-Host "Listo. Impresora: $Impresora" -ForegroundColor Green
  Write-Host 'Arrancará solo cada vez que se inicie sesión en Windows. Ya puedes cerrar esta ventana.'
  Write-Host 'Desactiva la suspensión del ordenador para que no se apague solo.'
  return
}

if (-not (Test-Path $conf)) { Write-Host 'Falta configurar el puente: ejecuta instalar.cmd.'; return }
$c = Get-Content $conf -Raw -Encoding UTF8 | ConvertFrom-Json
$nuevo = $false
$cerrojo = New-Object Threading.Mutex($true, ('PuenteEtiquetas-' + [IO.Path]::GetFileName($Carpeta)), [ref]$nuevo)
if (-not $nuevo) { return }
Write-Registro "Puente en marcha. Impresora: $($c.impresora)"
$hechas = @{}
$estadoAntes = ''
while ($true) {
  $espera = 3
  try {
    $estado = Get-EstadoImpresora $c.impresora
    if ($estado -ne $estadoAntes) { Write-Registro "Impresora: $estado"; $estadoAntes = $estado }
    $r = Invoke-Nube $c 'puente_tomar' @{ p_clave = $c.c; p_estado = $estado }
    if (-not $r.ok) {
      Write-Registro 'La clave ya no vale: el puente se ha quitado en la app.'
      $espera = 60
    } else {
      foreach ($t in @($r.trabajos)) {
        if ($null -eq $t) { continue }
        $bien = $true; $fallo = $null
        # Si ya salió pero no se pudo avisar, no se imprime dos veces
        if (-not $hechas.ContainsKey([string]$t.id)) {
          try {
            Send-Etiqueta $t.datos $c.impresora $AArchivo
            $hechas[[string]$t.id] = $true
            Write-Registro "Impresa la etiqueta $($t.id): $($t.datos.nombre)"
          } catch {
            $bien = $false; $fallo = $_.Exception.Message
            Write-Registro "Error en la etiqueta $($t.id): $fallo"
          }
        }
        Invoke-Nube $c 'puente_marcar' @{ p_clave = $c.c; p_id = $t.id; p_ok = $bien; p_error = $fallo } | Out-Null
      }
    }
  } catch {
    Write-Registro "Sin conexión o error: $($_.Exception.Message)"
    $espera = 10
  }
  if ($UnaVez) { break }
  Start-Sleep -Seconds $espera
}
