param([string]$Docx, [string]$Pdf)
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
try {
  $doc = $word.Documents.Open($Docx)
  foreach ($toc in $doc.TablesOfContents) { $toc.Update() }
  $doc.Fields.Update() | Out-Null
  # Word copies the direction of the field's paragraph onto every entry, so the
  # Arabic TOC comes out left to right. Make each entry right to left: title on
  # the right, dotted leader, page number on the left (wdReadingOrderRtl = 0).
  foreach ($toc in $doc.TablesOfContents) {
    foreach ($para in $toc.Range.Paragraphs) {
      $para.ReadingOrder = 0
      $para.Alignment = 3  # wdAlignParagraphJustify, so the leader fills the line
    }
  }
  $doc.Save()
  $doc.ExportAsFixedFormat($Pdf, 17)
  $doc.Close()
} finally {
  $word.Quit()
}
Write-Output "done"
