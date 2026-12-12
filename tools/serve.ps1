param([string]$Root, [int]$Port = 8765)
# 確認用の静的ファイルサーバー(localhostのみ)
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host "Serving $Root on http://localhost:$Port/"
$types = @{ ".html"="text/html; charset=utf-8"; ".js"="text/javascript; charset=utf-8"; ".css"="text/css; charset=utf-8"; ".json"="application/json"; ".png"="image/png"; ".svg"="image/svg+xml" }
$rootFull = [System.IO.Path]::GetFullPath($Root)
while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  try {
    $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
    if ($path -eq "" -or $path.EndsWith("/")) { $path = $path + "index.html" }
    $full = [System.IO.Path]::GetFullPath((Join-Path $rootFull $path))
    if ($full.StartsWith($rootFull) -and (Test-Path $full -PathType Leaf)) {
      $bytes = [System.IO.File]::ReadAllBytes($full)
      $ext = [System.IO.Path]::GetExtension($full).ToLower()
      $ctx.Response.ContentType = $(if ($types[$ext]) { $types[$ext] } else { "application/octet-stream" })
      $ctx.Response.Headers.Add("Cache-Control", "no-store")
      $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else { $ctx.Response.StatusCode = 404 }
    Write-Host "$($ctx.Response.StatusCode) /$path"
  } catch { $ctx.Response.StatusCode = 500 } finally { $ctx.Response.Close() }
}
