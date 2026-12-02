/** Triggers one browser download of `content` as `filename`. No network request. */
export function downloadTextFile(
  filename: string,
  content: string | Uint8Array,
  mime = 'text/markdown;charset=utf-8',
): void {
  const blob = new Blob([content as BlobPart], { type: mime })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  try {
    document.body.appendChild(anchor)
    anchor.click()
  } finally {
    anchor.remove()
    URL.revokeObjectURL(url)
  }
}
