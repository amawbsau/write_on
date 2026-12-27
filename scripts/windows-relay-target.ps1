# For the Windows workflow only (.github/workflows/windows.yml): somewhere on this computer that the
# browser launcher's relay may reach. It refuses every private address, so the loopback interface is
# given one from the range kept for documentation (RFC 5737), two names for it, and a certificate for
# the first that this computer trusts. It changes the computer it runs on: never run it on your own.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'This changes the computer: it runs only on a GitHub Actions runner.' }

$address = '203.0.113.10'
$name = 'relay.write-on.test'
New-NetIPAddress -InterfaceAlias 'Loopback Pseudo-Interface 1' -IPAddress $address -PrefixLength 32 -SkipAsSource $true -PolicyStore ActiveStore | Out-Null
Add-Content "$env:SystemRoot\System32\drivers\etc\hosts" "`r`n$address $name`r`n$address elsewhere.write-on.test"

$cert = New-SelfSignedCertificate -DnsName $name -CertStoreLocation Cert:\LocalMachine\My -NotAfter (Get-Date).AddDays(1)
$public = Join-Path $env:RUNNER_TEMP 'relay-target.cer'
$both = Join-Path $env:RUNNER_TEMP 'relay-target.pfx'
Export-Certificate -Cert $cert -FilePath $public | Out-Null
Import-Certificate -FilePath $public -CertStoreLocation Cert:\LocalMachine\Root | Out-Null
$word = ConvertTo-SecureString 'write-on' -AsPlainText -Force # it guards nothing: the certificate goes with the runner
Export-PfxCertificate -Cert $cert -FilePath $both -Password $word -CryptoAlgorithmOption AES256_SHA256 | Out-Null
Add-Content $env:GITHUB_ENV "WRITE_ON_RELAY_TARGET=$both"
