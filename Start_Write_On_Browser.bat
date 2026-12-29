@echo off
setlocal
set "WO_DIR=%~dp0"
set "WO_BAT=%~f0"
where powershell >nul 2>&1
if errorlevel 1 (
  echo PowerShell is required to run drafti.ng local server.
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
    if ($b[0] -eq 192 -and ($b[1] -eq 168 -or ($b[1] -eq 0 -and $b[2] -eq 0))) { return $true }
    if ($b[0] -eq 198 -and ($b[1] -eq 18 -or $b[1] -eq 19)) { return $true }
    if ($b[0] -ge 224) { return $true }
    return $false
  }
  $v6 = $Ip.GetAddressBytes()
  $lead = [System.BitConverter]::ToString($v6, 0, 12)
  if ($lead -eq '00-64-FF-9B-00-00-00-00-00-00-00-00') { return Test-BlockedIp ([System.Net.IPAddress]::new([byte[]]$v6[12..15])) }
  if ($lead -eq '00-00-00-00-00-00-00-00-00-00-00-00' -or $lead.StartsWith('20-02-')) { return $true }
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

# Whether drafti.ng's own page asked, with src/transport.js (the same rules as scripts/serve-ipad.js)
function Test-FromWriteOn {
  param([hashtable]$H)
  if ($H['x-writeon-relay'] -ne '1' -or $H.ContainsKey('service-worker')) { return $false }
  if ("localhost:$port", "127.0.0.1:$port" -notcontains $H['host']) { return $false }
  if ($H.ContainsKey('origin') -and $H['origin'] -ne "http://$($H['host'])") { return $false }
  if ($H.ContainsKey('sec-fetch-site') -and $H['sec-fetch-site'] -ne 'same-origin') { return $false }
  if ($H.ContainsKey('sec-fetch-dest') -and $H['sec-fetch-dest'] -ne 'empty') { return $false }
  return $true
}

# What a browser gets when it asks for a service worker's script: one that takes over from the worker it had,
# leaves, and loads its windows again from this server (the same script as in scripts/serve-ipad.js)
$leavingWorker = @'
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (event) {
  event.waitUntil(self.registration.unregister().then(function () {
    return self.clients.matchAll({ type: "window" });
  }).then(function (windows) {
    return Promise.all(windows.map(function (w) { return w.navigate(w.url.split("#")[0]).catch(function () {}); }));
  }));
});
'@

# The relay's every answer: text, never a page or a script, whatever the other end calls it
function Send-Relay {
  param([System.IO.Stream]$Stream, [int]$StatusCode, [byte[]]$BodyBytes, [string]$Text, [string]$PostId)
  $headers = @{
    'Content-Type' = 'text/plain; charset=utf-8'
    'X-Content-Type-Options' = 'nosniff'
    'Content-Security-Policy' = "sandbox; default-src 'none'"
    'Cross-Origin-Resource-Policy' = 'same-origin'
    'X-WriteOn-Proxy' = '1'
    'Cache-Control' = 'no-store'
  }
  if ($PostId) { $headers['X-Restli-Id'] = $PostId }
  if ($Text) { $BodyBytes = [System.Text.Encoding]::UTF8.GetBytes($Text) }
  Send-HttpResponse -Stream $Stream -StatusCode $StatusCode -ReasonPhrase 'Relay' -Headers $headers -BodyBytes $BodyBytes
}

# One https request to the first of these addresses that answers: they are already looked up and allowed, so
# the name is not looked up again. The certificate must be the name's. A redirect is handed back, not followed.
function Send-ToAddress {
  param([System.Net.IPAddress[]]$Addresses, [System.Uri]$Uri, [string]$HostName, [string]$Method, [hashtable]$Headers, [byte[]]$Body)
  $tcp = $null
  foreach ($address in $Addresses) {
    $tcp = [System.Net.Sockets.TcpClient]::new($address.AddressFamily)
    try {
      if ($tcp.ConnectAsync($address, $Uri.Port).Wait(10000)) { break }
    } catch {
      # Try the next address
    }
    $tcp.Close()
    $tcp = $null
  }
  if ($null -eq $tcp) { throw 'could not connect' }
  try {
    $tcp.ReceiveTimeout = 45000
    $tcp.SendTimeout = 45000
    $tls = [System.Net.Security.SslStream]::new($tcp.GetStream())
    $tls.AuthenticateAsClient($HostName, $null, [System.Security.Authentication.SslProtocols]::Tls12, $false)
    $named = if ($Uri.IsDefaultPort) { $HostName } else { "${HostName}:$($Uri.Port)" }
    $head = "$Method $($Uri.PathAndQuery) HTTP/1.1`r`nHost: $named`r`nConnection: close`r`nAccept-Encoding: identity`r`n"
    foreach ($k in $Headers.Keys) { $head += "${k}: $($Headers[$k] -replace '[\r\n]', ' ')`r`n" }
    if ($Method -ne 'GET' -and $Method -ne 'HEAD') { $head += "Content-Length: $($Body.Length)`r`n" } else { $Body = [byte[]]@() }
    $headBytes = [System.Text.Encoding]::ASCII.GetBytes($head + "`r`n")
    $tls.Write($headBytes, 0, $headBytes.Length)
    $tls.Write($Body, 0, $Body.Length)
    $tls.Flush()
    $all = [System.IO.MemoryStream]::new()
    $tls.CopyTo($all)
  } finally {
    $tcp.Close()
  }
  return Read-Answer $all.ToArray() $Method
}

# An HTTP answer read whole: its status, its x-restli-id and its body, put together when sent in chunks
function Read-Answer {
  param([byte[]]$Bytes, [string]$Method)
  $latin = [System.Text.Encoding]::GetEncoding(28591)
  $raw = $latin.GetString($Bytes)
  $end = $raw.IndexOf("`r`n`r`n")
  if ($end -lt 0 -or $raw -notmatch '^HTTP/1\.[01] (\d{3})') { throw 'no answer' }
  $status = [int]$matches[1]
  $head = $raw.Substring(0, $end)
  $body = $raw.Substring($end + 4)
  if ($head -match '(?im)^transfer-encoding:.*chunked') {
    $whole = [System.Text.StringBuilder]::new()
    $at = 0
    while ($true) {
      $line = $body.IndexOf("`r`n", $at)
      if ($line -lt 0) { throw 'the answer was cut short' }
      $size = [System.Convert]::ToInt32($body.Substring($at, $line - $at).Split(';')[0].Trim(), 16)
      if ($size -eq 0) { break }
      if ($line + 2 + $size -gt $body.Length) { throw 'the answer was cut short' }
      [void]$whole.Append($body, $line + 2, $size)
      $at = $line + 4 + $size
    }
    $body = $whole.ToString()
  } elseif ($Method -ne 'HEAD' -and $head -match '(?im)^content-length:\s*(\d+)' -and $body.Length -lt [long]$matches[1]) {
    throw 'the answer was cut short'
  }
  $postId = if ($head -match '(?im)^x-restli-id:[ \t]*([^\r\n]*)') { $matches[1] } else { '' }
  return @{ Status = $status; Body = $latin.GetBytes($body); PostId = $postId }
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

$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
$listener.Start()

Write-Host ""
Write-Host "drafti.ng Browser Server is running at $baseUrl" -ForegroundColor Green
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

      if ($reqHeaders['service-worker'] -eq 'script') {
        if ("localhost:$port", "127.0.0.1:$port" -notcontains $reqHeaders['host']) {
          Send-Relay -Stream $stream -StatusCode 403 -Text 'The relay answers only drafti.ng'
          continue
        }
        Send-HttpResponse -Stream $stream -StatusCode 200 -ReasonPhrase 'OK' -Headers @{ 'Content-Type' = 'application/javascript; charset=utf-8'; 'Cache-Control' = 'no-store'; 'X-Content-Type-Options' = 'nosniff' } -BodyBytes ([System.Text.Encoding]::UTF8.GetBytes($leavingWorker.Replace("`r`n", "`n")))
        continue
      }

      if ($reqPath -eq '/__writeon_ping') {
        Send-HttpResponse -Stream $stream -StatusCode 200 -ReasonPhrase 'OK' -Headers @{ 'Content-Type' = 'text/plain; charset=utf-8'; 'Cache-Control' = 'no-store' } -BodyBytes ([System.Text.Encoding]::UTF8.GetBytes('ok'))
        continue
      }

      if ($reqPath -eq '/' -or $reqPath -eq '/write_on.html') {
        $pageBytes = [System.IO.File]::ReadAllBytes($htmlPath)
        Send-HttpResponse -Stream $stream -StatusCode 200 -ReasonPhrase 'OK' -Headers @{ 'Content-Type' = 'text/html; charset=utf-8'; 'Cache-Control' = 'no-cache'; 'X-Content-Type-Options' = 'nosniff'; 'Referrer-Policy' = 'no-referrer'; 'Content-Security-Policy' = "script-src 'self' 'unsafe-inline'; worker-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'" } -BodyBytes $pageBytes
        continue
      }

      if ($reqPath -eq '/__writeon_proxy') {
        if (-not (Test-FromWriteOn $reqHeaders)) {
          Send-Relay -Stream $stream -StatusCode 403 -Text 'The relay answers only drafti.ng'
          continue
        }
        $targetParam = ''
        foreach ($pair in ($reqQuery -split '&')) {
          if ($pair -match '^url=(.*)$') {
            $targetParam = [System.Uri]::UnescapeDataString($matches[1].Replace('+', ' '))
            break
          }
        }
        $targetUri = $null
        if (-not [System.Uri]::TryCreate($targetParam, [System.UriKind]::Absolute, [ref]$targetUri) -or $targetUri.Scheme -ne 'https' -or $targetUri.UserInfo) {
          Send-Relay -Stream $stream -StatusCode 403 -Text 'Proxy allows https:// URLs only, with no name or password'
          continue
        }
        $uHost = if ($targetUri.HostNameType -eq 'Dns') { $targetUri.IdnHost.ToLowerInvariant() } else { $targetUri.DnsSafeHost }
        if ([string]::IsNullOrWhiteSpace($uHost) -or $uHost -eq 'localhost' -or $uHost.EndsWith('.localhost') -or $uHost.EndsWith('.local') -or $uHost.EndsWith('.internal')) {
          Send-Relay -Stream $stream -StatusCode 403 -Text 'Blocked local target'
          continue
        }
        try {
          $addrs = [System.Net.Dns]::GetHostAddresses($uHost)
        } catch {
          Send-Relay -Stream $stream -StatusCode 502 -Text 'DNS lookup failed'
          continue
        }
        if ($addrs.Length -eq 0 -or @($addrs | Where-Object { Test-BlockedIp $_ }).Count -gt 0) {
          Send-Relay -Stream $stream -StatusCode 403 -Text 'Blocked private IP target'
          continue
        }

        $outHeaders = @{}
        foreach ($allowed in @('authorization', 'content-type', 'accept', 'accept-version', 'linkedin-version', 'x-restli-protocol-version')) {
          if ($reqHeaders.ContainsKey($allowed)) { $outHeaders[$allowed] = $reqHeaders[$allowed] }
        }
        try {
          $answer = Send-ToAddress -Addresses $addrs -Uri $targetUri -HostName $uHost -Method $method -Headers $outHeaders -Body $reqBodyBytes
          Send-Relay -Stream $stream -StatusCode $answer.Status -BodyBytes $answer.Body -PostId $answer.PostId
        } catch {
          Send-Relay -Stream $stream -StatusCode 502 -Text "Upstream relay failed: $($_.Exception.Message)"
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
