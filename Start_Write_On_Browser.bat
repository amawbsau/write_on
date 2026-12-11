@echo off
setlocal
set "WO_DIR=%~dp0"
set "WO_BAT=%~f0"
where powershell >nul 2>&1
if errorlevel 1 (
  echo PowerShell is required to run Write_On local server.
  pause
  exit /b 1
)
powershell -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "$raw = [System.IO.File]::ReadAllText($env:WO_BAT, [System.Text.Encoding]::UTF8); $tag = '<#WO' + '_PS#>'; $idx = $raw.IndexOf($tag); & ([scriptblock]::Create($raw.Substring($idx + $tag.Length)))"
exit /b %ERRORLEVEL%

<#WO_PS#>
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Net.Http

$port = 8765
$baseUrl = "http://localhost:$port/"
$rootDir = $env:WO_DIR.TrimEnd('\', '/')
$htmlPath = Join-Path $rootDir 'write_on.html'

if (-not (Test-Path -LiteralPath $htmlPath)) {
  Write-Host "Could not find write_on.html in $rootDir" -ForegroundColor Red
  exit 1
}

function Test-BlockedIp {
  param([System.Net.IPAddress]$Ip)
  if ($null -eq $Ip) { return $true }
  if ([System.Net.IPAddress]::IsLoopback($Ip)) { return $true }
  if ($Ip.IsIPv4MappedToIPv6) { $Ip = $Ip.MapToIPv4() }
  if ($Ip.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork) {
    $b = $Ip.GetAddressBytes()
    if ($b[0] -eq 0 -or $b[0] -eq 10 -or $b[0] -eq 127) { return $true }
    if ($b[0] -eq 100 -and $b[1] -ge 64 -and $b[1] -le 127) { return $true }
    if ($b[0] -eq 169 -and $b[1] -eq 254) { return $true }
    if ($b[0] -eq 172 -and $b[1] -ge 16 -and $b[1] -le 31) { return $true }
    if ($b[0] -eq 192 -and $b[1] -eq 168) { return $true }
    if ($b[0] -ge 224) { return $true }
    return $false
  }
  $v6 = $Ip.GetAddressBytes()
  if (($v6[0] -band 0xFE) -eq 0xFC) { return $true }
  if ($Ip.IsIPv6LinkLocal -or $Ip.IsIPv6Multicast -or $Ip.IsIPv6SiteLocal) { return $true }
  if ($Ip.Equals([System.Net.IPAddress]::IPv6None) -or $Ip.Equals([System.Net.IPAddress]::IPv6Any)) { return $true }
  return $false
}

function Send-HttpResponse {
  param(
    [System.IO.Stream]$Stream,
    [int]$StatusCode,
    [string]$ReasonPhrase,
    [hashtable]$Headers,
    [byte[]]$BodyBytes
  )
  if ($null -eq $BodyBytes) { $BodyBytes = [byte[]]@() }
  $sb = [System.Text.StringBuilder]::new()
  [void]$sb.Append("HTTP/1.1 $StatusCode $ReasonPhrase`r`n")
  [void]$sb.Append("Content-Length: $($BodyBytes.Length)`r`n")
  [void]$sb.Append("Connection: close`r`n")
  foreach ($k in $Headers.Keys) {
    $val = [string]$Headers[$k] -replace "[\r\n]", ' '
    [void]$sb.Append("${k}: ${val}`r`n")
  }
  [void]$sb.Append("`r`n")
  $hdrBytes = [System.Text.Encoding]::ASCII.GetBytes($sb.ToString())
  $Stream.Write($hdrBytes, 0, $hdrBytes.Length)
  if ($BodyBytes.Length -gt 0) {
    $Stream.Write($BodyBytes, 0, $BodyBytes.Length)
  }
  $Stream.Flush()
}

$pingHandler = [System.Net.Http.HttpClientHandler]::new()
$pingClient = [System.Net.Http.HttpClient]::new($pingHandler)
$pingClient.Timeout = [TimeSpan]::FromMilliseconds(800)
try {
  $pingResp = $pingClient.GetAsync("http://127.0.0.1:$port/__writeon_ping").GetAwaiter().GetResult()
  if ($pingResp.IsSuccessStatusCode) {
    Start-Process $baseUrl | Out-Null
    exit 0
  }
} catch {
  # Not already running; start listener below
}

$proxyHandler = [System.Net.Http.HttpClientHandler]::new()
$proxyHandler.AllowAutoRedirect = $false
$proxyClient = [System.Net.Http.HttpClient]::new($proxyHandler)
$proxyClient.Timeout = [TimeSpan]::FromSeconds(45)

$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
$listener.Start()

Write-Host ""
Write-Host "Write_On Browser Server is running at $baseUrl" -ForegroundColor Green
Write-Host "Keep this window open while publishing to gwilym.blog or LinkedIn."
Write-Host "Your drafts are saved to $baseUrl in your browser."
Write-Host "Press Ctrl+C to stop."
Write-Host ""

Start-Process $baseUrl | Out-Null

$headerEndBytes = [byte[]]@(13, 10, 13, 10)
try {
  while ($true) {
    $client = $listener.AcceptTcpClient()
    try {
      $client.ReceiveTimeout = 15000
      $client.SendTimeout = 15000
      $stream = $client.GetStream()
      $buf = [System.Collections.Generic.List[byte]]::new()
      $chunk = New-Object byte[] 8192
      $headerEndIdx = -1

      while ($headerEndIdx -eq -1) {
        $n = $stream.Read($chunk, 0, $chunk.Length)
        if ($n -le 0) { break }
        for ($i = 0; $i -lt $n; $i++) { $buf.Add($chunk[$i]) }
        $arr = $buf.ToArray()
        for ($p = 0; $p -le ($arr.Length - 4); $p++) {
          if ($arr[$p] -eq 13 -and $arr[$p + 1] -eq 10 -and $arr[$p + 2] -eq 13 -and $arr[$p + 3] -eq 10) {
            $headerEndIdx = $p
            break
          }
        }
        if ($buf.Count -gt 65536) { break }
      }

      if ($headerEndIdx -eq -1) { continue }

      $allArr = $buf.ToArray()
      $hdrStr = [System.Text.Encoding]::ASCII.GetString($allArr, 0, $headerEndIdx)
      $lines = $hdrStr -split "`r`n"
      if ($lines.Count -eq 0) { continue }
      $reqParts = $lines[0] -split '\s+'
      if ($reqParts.Count -lt 2) { continue }
      $method = $reqParts[0].ToUpperInvariant()
      $rawTarget = $reqParts[1]

      $reqHeaders = @{}
      for ($li = 1; $li -lt $lines.Count; $li++) {
        $colon = $lines[$li].IndexOf(':')
        if ($colon -gt 0) {
          $hk = $lines[$li].Substring(0, $colon).Trim().ToLowerInvariant()
          $hv = $lines[$li].Substring($colon + 1).Trim()
          $reqHeaders[$hk] = $hv
        }
      }

      $contentLength = 0
      if ($reqHeaders.ContainsKey('content-length')) {
        [void][int]::TryParse($reqHeaders['content-length'], [ref]$contentLength)
      }
      if ($contentLength -gt 26214400) {
        Send-HttpResponse -Stream $stream -StatusCode 413 -ReasonPhrase 'Payload Too Large' -Headers @{ 'Content-Type' = 'text/plain; charset=utf-8' } -BodyBytes ([System.Text.Encoding]::UTF8.GetBytes('Payload too large'))
        continue
      }

      $bodyStream = [System.IO.MemoryStream]::new()
      $bodyStart = $headerEndIdx + 4
      $alreadyHave = $allArr.Length - $bodyStart
      if ($alreadyHave -gt 0) {
        $takeInit = if ($contentLength -gt 0) { [Math]::Min($alreadyHave, $contentLength) } else { $alreadyHave }
        $bodyStream.Write($allArr, $bodyStart, $takeInit)
      }
      while ($bodyStream.Length -lt $contentLength) {
        $need = [Math]::Min($chunk.Length, [int]($contentLength - $bodyStream.Length))
        $readN = $stream.Read($chunk, 0, $need)
        if ($readN -le 0) { break }
        $bodyStream.Write($chunk, 0, $readN)
      }
      $reqBodyBytes = $bodyStream.ToArray()

      $qIdx = $rawTarget.IndexOf('?')
      $reqPath = if ($qIdx -ge 0) { $rawTarget.Substring(0, $qIdx) } else { $rawTarget }
      $reqQuery = if ($qIdx -ge 0) { $rawTarget.Substring($qIdx + 1) } else { '' }

      if ($reqPath -eq '/__writeon_ping') {
        Send-HttpResponse -Stream $stream -StatusCode 200 -ReasonPhrase 'OK' -Headers @{ 'Content-Type' = 'text/plain; charset=utf-8'; 'Cache-Control' = 'no-store' } -BodyBytes ([System.Text.Encoding]::UTF8.GetBytes('ok'))
        continue
      }

      if ($reqPath -eq '/' -or $reqPath -eq '/write_on.html') {
        $pageBytes = [System.IO.File]::ReadAllBytes($htmlPath)
        Send-HttpResponse -Stream $stream -StatusCode 200 -ReasonPhrase 'OK' -Headers @{ 'Content-Type' = 'text/html; charset=utf-8'; 'Cache-Control' = 'no-cache' } -BodyBytes $pageBytes
        continue
      }

      if ($reqPath -eq '/__writeon_proxy') {
        $targetParam = ''
        foreach ($pair in ($reqQuery -split '&')) {
          if ($pair -match '^url=(.*)$') {
            $targetParam = [System.Uri]::UnescapeDataString($matches[1].Replace('+', ' '))
            break
          }
        }
        $targetUri = $null
        if (-not [System.Uri]::TryCreate($targetParam, [System.UriKind]::Absolute, [ref]$targetUri) -or $targetUri.Scheme -ne 'https') {
          Send-HttpResponse -Stream $stream -StatusCode 403 -ReasonPhrase 'Forbidden' -Headers @{ 'Content-Type' = 'text/plain; charset=utf-8'; 'X-WriteOn-Proxy' = '1' } -BodyBytes ([System.Text.Encoding]::UTF8.GetBytes('Proxy allows https:// URLs only'))
          continue
        }
        $uHost = $targetUri.DnsSafeHost.ToLowerInvariant()
        if ([string]::IsNullOrWhiteSpace($uHost) -or $uHost -eq 'localhost' -or $uHost.EndsWith('.localhost') -or $uHost.EndsWith('.local') -or $uHost.EndsWith('.internal')) {
          Send-HttpResponse -Stream $stream -StatusCode 403 -ReasonPhrase 'Forbidden' -Headers @{ 'Content-Type' = 'text/plain; charset=utf-8'; 'X-WriteOn-Proxy' = '1' } -BodyBytes ([System.Text.Encoding]::UTF8.GetBytes('Blocked local target'))
          continue
        }
        try {
          $addrs = [System.Net.Dns]::GetHostAddresses($uHost)
          $blocked = $false
          foreach ($a in $addrs) {
            if (Test-BlockedIp $a) { $blocked = $true; break }
          }
          if ($addrs.Length -eq 0 -or $blocked) {
            Send-HttpResponse -Stream $stream -StatusCode 403 -ReasonPhrase 'Forbidden' -Headers @{ 'Content-Type' = 'text/plain; charset=utf-8'; 'X-WriteOn-Proxy' = '1' } -BodyBytes ([System.Text.Encoding]::UTF8.GetBytes('Blocked private IP target'))
            continue
          }
        } catch {
          Send-HttpResponse -Stream $stream -StatusCode 502 -ReasonPhrase 'Bad Gateway' -Headers @{ 'Content-Type' = 'text/plain; charset=utf-8'; 'X-WriteOn-Proxy' = '1' } -BodyBytes ([System.Text.Encoding]::UTF8.GetBytes('DNS lookup failed'))
          continue
        }

        $outMsg = [System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::new($method), $targetUri)
        foreach ($allowed in @('authorization', 'accept', 'accept-version', 'linkedin-version', 'x-restli-protocol-version')) {
          if ($reqHeaders.ContainsKey($allowed)) {
            [void]$outMsg.Headers.TryAddWithoutValidation($allowed, $reqHeaders[$allowed])
          }
        }
        if ($method -ne 'GET' -and $method -ne 'HEAD' -and $reqBodyBytes.Length -gt 0) {
          $outContent = [System.Net.Http.ByteArrayContent]::new($reqBodyBytes)
          if ($reqHeaders.ContainsKey('content-type')) {
            [void]$outContent.Headers.TryAddWithoutValidation('Content-Type', $reqHeaders['content-type'])
          }
          $outMsg.Content = $outContent
        }
        try {
          $upResp = $proxyClient.SendAsync($outMsg).GetAwaiter().GetResult()
          $upBytes = $upResp.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult()
          $ct = if ($upResp.Content.Headers.ContentType) { $upResp.Content.Headers.ContentType.ToString() } else { 'application/octet-stream' }
          Send-HttpResponse -Stream $stream -StatusCode ([int]$upResp.StatusCode) -ReasonPhrase 'OK' -Headers @{ 'Content-Type' = $ct; 'X-WriteOn-Proxy' = '1'; 'Cache-Control' = 'no-store' } -BodyBytes $upBytes
        } catch {
          Send-HttpResponse -Stream $stream -StatusCode 502 -ReasonPhrase 'Bad Gateway' -Headers @{ 'Content-Type' = 'text/plain; charset=utf-8'; 'X-WriteOn-Proxy' = '1' } -BodyBytes ([System.Text.Encoding]::UTF8.GetBytes($_.Exception.Message))
        }
        continue
      }

      Send-HttpResponse -Stream $stream -StatusCode 404 -ReasonPhrase 'Not Found' -Headers @{ 'Content-Type' = 'text/plain; charset=utf-8' } -BodyBytes ([System.Text.Encoding]::UTF8.GetBytes('Not found'))
    } catch {
      # Keep server loop alive on single bad socket read
    } finally {
      $client.Close()
    }
  }
} finally {
  $listener.Stop()
}
