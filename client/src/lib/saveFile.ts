/**
 * FR-67: saves a file where the librarian chooses (decision 14): Chrome and Edge open a "Save as" window; other
 * browsers download it to their download folder. Returns false if the librarian closed the window.
 */
export async function saveFile(blob: Blob, name: string, description: string, accept: Record<string, string[]>) {
  const picker = (window as unknown as { showSaveFilePicker?: (o: object) => Promise<FileSystemFileHandleLike> })
    .showSaveFilePicker
  if (picker) {
    try {
      const handle = await picker({ suggestedName: name, types: [{ description, accept }] })
      const writable = await handle.createWritable()
      await writable.write(blob)
      await writable.close()
      return true
    } catch (e) {
      if ((e as { name?: string }).name === 'AbortError') return false
      // e.g. not allowed in this frame: download instead
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return true
}

interface FileSystemFileHandleLike {
  createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>
}
