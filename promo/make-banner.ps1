Add-Type -AssemblyName System.Drawing
$w = 1600; $h = 900
$bmp = New-Object System.Drawing.Bitmap($w, $h)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = 'AntiAlias'
$g.TextRenderingHint = 'ClearTypeGridFit'
$rect = New-Object System.Drawing.Rectangle(0, 0, $w, $h)
$bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, [System.Drawing.Color]::FromArgb(11, 18, 15), [System.Drawing.Color]::FromArgb(16, 34, 27), 45)
$g.FillRectangle($bg, $rect)
$mint = [System.Drawing.Color]::FromArgb(62, 213, 152)
$white = [System.Drawing.Color]::FromArgb(245, 248, 246)
$muted = [System.Drawing.Color]::FromArgb(165, 178, 171)
$fontTitle = New-Object System.Drawing.Font('Microsoft YaHei UI', 86, [System.Drawing.FontStyle]::Bold)
$fontTag = New-Object System.Drawing.Font('Microsoft YaHei UI', 34, [System.Drawing.FontStyle]::Regular)
$fontLabel = New-Object System.Drawing.Font('Microsoft YaHei UI', 19, [System.Drawing.FontStyle]::Bold)
$fontStat = New-Object System.Drawing.Font('Segoe UI', 46, [System.Drawing.FontStyle]::Bold)
$fontSmall = New-Object System.Drawing.Font('Microsoft YaHei UI', 18, [System.Drawing.FontStyle]::Regular)
$g.DrawString('TYCL Lite', $fontTitle, (New-Object System.Drawing.SolidBrush($white)), 90, 88)
$g.DrawString('两个标签，一个世界。', $fontTag, (New-Object System.Drawing.SolidBrush($mint)), 96, 210)
$g.FillEllipse((New-Object System.Drawing.SolidBrush($mint)), 92, 300, 10, 10)
$g.DrawString('游戏库 · Mod / 整合包下载 · 启动', $fontLabel, (New-Object System.Drawing.SolidBrush($muted)), 114, 288)
$cards = @(@('2', '个顶部标签'), @('98.6', 'MB 安装包'), @('388', 'MB 空闲内存'))
$x = 92
foreach ($c in $cards) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $r = New-Object System.Drawing.Rectangle($x, 390, 430, 190)
  $path.AddArc($r.X, $r.Y, 24, 24, 180, 90)
  $path.AddArc($r.Right - 24, $r.Y, 24, 24, 270, 90)
  $path.AddArc($r.Right - 24, $r.Bottom - 24, 24, 24, 0, 90)
  $path.AddArc($r.X, $r.Bottom - 24, 24, 24, 90, 90)
  $path.CloseFigure()
  $g.FillPath((New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(20, 28, 24))), $path)
  $g.DrawPath((New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(45, 62, 213, 152), 1)), $path)
  $g.DrawString($c[0], $fontStat, (New-Object System.Drawing.SolidBrush($white)), $x + 34, 420)
  $g.DrawString($c[1], $fontSmall, (New-Object System.Drawing.SolidBrush($muted)), $x + 36, 505)
  $x += 462
}
$g.DrawString('轻量不是简陋，是把不需要的东西真的拿掉。', $fontTag, (New-Object System.Drawing.SolidBrush($white)), 92, 670)
$g.DrawString('无新闻 · 无 AI · 无联机 · 无自动更新 · 独立数据目录', $fontSmall, (New-Object System.Drawing.SolidBrush($muted)), 96, 750)
$g.FillRectangle((New-Object System.Drawing.SolidBrush($mint)), 92, 825, 34, 4)
$g.DrawString('TYCL LITE 1.0.0', $fontSmall, (New-Object System.Drawing.SolidBrush($mint)), 142, 812)
$bmp.Save((Join-Path (Resolve-Path 'tycl').Path 'promo\lite-banner.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
