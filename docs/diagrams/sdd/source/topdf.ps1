param([string]$in,[string]$out,[switch]$updateToc)
$w = New-Object -ComObject Word.Application
$w.Visible = $false
$w.DisplayAlerts = 0
try {
  $d = $w.Documents.Open($in, $false, $false)
  if ($updateToc) { foreach ($t in $d.TablesOfContents) { $t.Update() }; foreach ($t in $d.TablesOfFigures) { $t.Update() }; $d.Fields.Update() | Out-Null; foreach ($t in $d.TablesOfContents) { $t.Update() }; $d.Save() }
  # 17 = PDF; the headings become the bookmarks of the PDF (CreateBookmarks = 1)
  $d.ExportAsFixedFormat($out, 17, $false, 0, 0, 1, 1, 0, $true, $true, 1)
  $d.Close($false)
} finally { $w.Quit() }
