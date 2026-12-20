import { useEffect, useRef, useState } from 'react'
import { Alert, Badge, Button, Card, Divider, FileButton, Group, Modal, Stack, Table, Text, Title } from '@mantine/core'
import { modals } from '@mantine/modals'
import { notifications } from '@mantine/notifications'
import { IconDatabaseExport, IconDownload, IconFileImport, IconHistory, IconRestore, IconTableExport } from '@tabler/icons-react'
import { ErrorAlert } from '../../components/ErrorAlert'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { formatDateTime } from '../../lib/format'
import { api, ApiError, downloadFile } from '../../lib/http'
import { saveFile } from '../../lib/saveFile'
import { db } from '../../sync/db'
import { usePendingCount, useSyncEngine } from '../../sync/useSync'

/** One automatic backup (server: BackupRepository.AutoBackup). */
interface AutoBackup {
  id: string
  createdAt: string
  reason: 'DAILY' | 'BEFORE_RESTORE'
  sizeBytes: number
}

/** Answer of a restore (server: BackupControl.RestoreResult). */
interface RestoreResult {
  backupCreatedAt: string | null
  counts: Record<string, number>
}

/** Answer of an import (server: ImportControl.ImportResult). */
export interface ImportResult {
  items: number
  copies: number
  rows: number
  problems: { row: number; title: string | null; message: string }[]
}

/** What a backup file says about itself, read on the device before the restore is confirmed. */
interface BackupHeader {
  createdAt: string
  libraryName: string
  counts: Record<string, number>
}

const kb = (bytes: number) => (bytes < 1024 ? `${bytes} B` : `${Math.round(bytes / 1024)} KB`)

/** "12 items, 15 copies, 4 patrons, 7 loans" from the counts of a backup. */
function countText(counts: Record<string, number>) {
  const n = (k: string, one: string, many: string) => {
    const v = counts[k] ?? 0
    return `${v} ${v === 1 ? one : many}`
  }
  return [n('media_item', 'item', 'items'), n('copy', 'copy', 'copies'), n('patron', 'patron', 'patrons'), n('loan', 'loan', 'loans')].join(', ')
}

/**
 * UC-19 Back Up, Import and Export Data (FR-67 – FR-69, FR-77, NFR-7): backup to a file, restore from a file or from
 * an automatic backup, export to CSV and import of a catalog from CSV. All of it needs the server.
 */
export function DataCard() {
  const online = useOnlineStatus()
  const engine = useSyncEngine()
  const pending = usePendingCount()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [autoBackups, setAutoBackups] = useState<AutoBackup[] | null>(null)
  const [imported, setImported] = useState<ImportResult | null>(null)
  const restoreReset = useRef<() => void>(null)
  const importReset = useRef<() => void>(null)

  const loadAutoBackups = () =>
    api<AutoBackup[]>('/api/data/auto-backups')
      .then(setAutoBackups)
      .catch(() => setAutoBackups(null))

  useEffect(() => {
    if (!online) return
    let cancelled = false
    api<AutoBackup[]>('/api/data/auto-backups')
      .then((b) => !cancelled && setAutoBackups(b))
      .catch(() => !cancelled && setAutoBackups(null))
    const reload = () => void loadAutoBackups()
    window.addEventListener('plms:auto-backups', reload)
    return () => {
      cancelled = true
      window.removeEventListener('plms:auto-backups', reload)
    }
  }, [online])

  const run = async (what: string, action: () => Promise<void>) => {
    setBusy(what)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(null)
    }
  }

  /** FR-67: the changes of this device first, then the file of the server. */
  const backUp = () =>
    run('backup', async () => {
      await engine.syncNow()
      const { blob, name } = await downloadFile('/api/data/backup')
      if (await saveFile(blob, name, 'PLMS backup', { 'application/json': ['.json'] })) {
        notifications.show({ color: 'teal', title: 'Backup saved', message: `${name} contains all data of your library.` })
      }
    })

  /** FR-68: the device downloads the restored library again (new epoch). */
  const restored = async (r: RestoreResult) => {
    await engine.syncNow()
    void loadAutoBackups()
    notifications.show({
      color: 'teal',
      title: 'Library restored',
      message: `The data of the backup${r.backupCreatedAt ? ` of ${formatDateTime(r.backupCreatedAt)}` : ''} replaced the data of your library (${countText(r.counts)}). Your other devices download it again.`,
      autoClose: 10000,
    })
  }

  const confirmRestore = (title: string, detail: string, action: () => Promise<RestoreResult>) =>
    modals.openConfirmModal({
      title,
      children: (
        <Stack gap="xs">
          <Text size="sm">{detail}</Text>
          <Text size="sm">
            All current data of the library is <b>replaced</b> on all devices. The current data is kept as an automatic
            backup first, so that you can go back.
          </Text>
        </Stack>
      ),
      labels: { confirm: 'Restore', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: () => void run('restore', async () => restored(await action())),
    })

  const restoreFile = async (file: File | null) => {
    restoreReset.current?.()
    if (!file) return
    setError(null)
    if (pending > 0 || (await db.outbox.where('state').equals('pending').count()) > 0) {
      setError(new ApiError('PENDING', 'Some changes of this device have not been synchronised yet.', 'Wait until they are synchronised, then restore.', 0))
      return
    }
    let header: BackupHeader | null = null
    try {
      const doc = JSON.parse(await file.text()) as Partial<BackupHeader> & { format?: string }
      if (doc.format === 'plms-backup' && doc.createdAt) header = doc as BackupHeader
    } catch {
      header = null
    }
    // the server checks the file completely; a file that is no backup is refused there as well (UC-19 3a)
    confirmRestore(
      `Restore “${file.name}”?`,
      header
        ? `Backup of “${header.libraryName}” from ${formatDateTime(header.createdAt)}: ${countText(header.counts)}.`
        : 'This file does not look like a PLMS backup. The server will check it.',
      () => api<RestoreResult>('/api/data/restore', { method: 'POST', rawBody: file, contentType: 'application/json', timeoutMs: 120000 }),
    )
  }

  const downloadAuto = (b: AutoBackup) =>
    run(`download-${b.id}`, async () => {
      const { blob, name } = await downloadFile(`/api/data/auto-backups/${b.id}`)
      await saveFile(blob, name, 'PLMS backup', { 'application/json': ['.json'] })
    })

  /** FR-69 */
  const exportCsv = () =>
    run('export', async () => {
      await engine.syncNow()
      const { blob, name } = await downloadFile('/api/data/export')
      if (await saveFile(blob, name, 'CSV files (ZIP)', { 'application/zip': ['.zip'] })) {
        notifications.show({ color: 'teal', title: 'Exported', message: `${name}: catalog.csv, patrons.csv and loans.csv.` })
      }
    })

  /** FR-77 */
  const importCsv = (file: File | null) => {
    importReset.current?.()
    if (!file) return
    void run('import', async () => {
      const r = await api<ImportResult>('/api/data/import/catalog', {
        method: 'POST',
        rawBody: file,
        contentType: 'text/csv',
        timeoutMs: 120000,
      })
      setImported(r)
      void engine.syncNow()
    })
  }

  return (
    <Card withBorder padding="lg" data-testid="data-card">
      <Title order={4} mb="xs">
        Data
      </Title>
      <Text size="sm" c="dimmed" mb="md">
        Save all data of your library to a file, restore it from a file, or exchange the catalog with a spreadsheet.
      </Text>
      <Stack gap="md">
        {!online && (
          <Alert color="gray" variant="light">
            Backups, restores, exports and imports need an internet connection.
          </Alert>
        )}
        <ErrorAlert error={error} />
        <div>
          <Text size="sm" fw={600} mb={4}>
            Backup
          </Text>
          <Group gap="xs">
            <Button size="xs" leftSection={<IconDatabaseExport size={16} />} onClick={() => void backUp()} loading={busy === 'backup'} disabled={!online || !!busy}>
              Back up
            </Button>
            <FileButton onChange={(f) => void restoreFile(f)} accept="application/json,.json" resetRef={restoreReset}>
              {(props) => (
                <Button {...props} size="xs" variant="light" color="red" leftSection={<IconRestore size={16} />} loading={busy === 'restore'} disabled={!online || !!busy}>
                  Restore from a file…
                </Button>
              )}
            </FileButton>
          </Group>
        </div>

        <div data-testid="auto-backups">
          <Group gap={6} mb={4}>
            <IconHistory size={16} />
            <Text size="sm" fw={600}>
              Automatic backups
            </Text>
          </Group>
          <Text size="xs" c="dimmed" mb="xs">
            PLMS saves your library every day on the server and keeps the seven most recent backups.
          </Text>
          {autoBackups && autoBackups.length === 0 && (
            <Text size="sm" c="dimmed">
              No automatic backup yet; the first one is made within a day.
            </Text>
          )}
          {autoBackups && autoBackups.length > 0 && (
            <Table verticalSpacing={4}>
              <Table.Tbody>
                {autoBackups.map((b) => (
                  <Table.Tr key={b.id} data-testid="auto-backup">
                    <Table.Td>
                      <Text size="sm">{formatDateTime(b.createdAt)}</Text>
                      <Group gap={4}>
                        {b.reason === 'BEFORE_RESTORE' && (
                          <Badge size="xs" variant="light" color="orange">
                            before a restore
                          </Badge>
                        )}
                        <Text size="xs" c="dimmed">
                          {kb(b.sizeBytes)}
                        </Text>
                      </Group>
                    </Table.Td>
                    <Table.Td ta="right">
                      <Group gap={4} justify="flex-end" wrap="nowrap">
                        <Button size="compact-xs" variant="subtle" leftSection={<IconDownload size={14} />} onClick={() => void downloadAuto(b)} disabled={!online || !!busy}>
                          Save
                        </Button>
                        <Button
                          size="compact-xs"
                          variant="subtle"
                          color="red"
                          onClick={() =>
                            confirmRestore(
                              'Restore the automatic backup?',
                              `Automatic backup of ${formatDateTime(b.createdAt)}.`,
                              () => api<RestoreResult>(`/api/data/auto-backups/${b.id}/restore`, { method: 'POST', body: {}, timeoutMs: 120000 }),
                            )
                          }
                          disabled={!online || !!busy}
                          aria-label={`Restore the backup of ${formatDateTime(b.createdAt)}`}
                        >
                          Restore
                        </Button>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
        </div>

        <Divider />
        <div>
          <Text size="sm" fw={600} mb={4}>
            CSV
          </Text>
          <Text size="xs" c="dimmed" mb="xs">
            The export contains catalog.csv (one row per copy), patrons.csv and loans.csv. A catalog in the format of
            catalog.csv can be imported; items that are already in the catalog are skipped.
          </Text>
          <Group gap="xs">
            <Button size="xs" variant="light" leftSection={<IconTableExport size={16} />} onClick={() => void exportCsv()} loading={busy === 'export'} disabled={!online || !!busy}>
              Export to CSV
            </Button>
            <FileButton onChange={importCsv} accept="text/csv,.csv" resetRef={importReset}>
              {(props) => (
                <Button {...props} size="xs" variant="light" leftSection={<IconFileImport size={16} />} loading={busy === 'import'} disabled={!online || !!busy}>
                  Import a catalog…
                </Button>
              )}
            </FileButton>
          </Group>
        </div>
      </Stack>
      <ImportResultDialog result={imported} onClose={() => setImported(null)} />
    </Card>
  )
}

/** FR-77: what was imported and the rows that could not be imported. */
function ImportResultDialog({ result, onClose }: { result: ImportResult | null; onClose: () => void }) {
  return (
    <Modal opened={result !== null} onClose={onClose} title="Import finished" size="lg">
      {result && (
        <Stack gap="sm">
          <Text size="sm" data-testid="import-summary">
            {result.items} item{result.items === 1 ? '' : 's'} with {result.copies} cop{result.copies === 1 ? 'y' : 'ies'} imported
            from {result.rows} row{result.rows === 1 ? '' : 's'}.
          </Text>
          {result.problems.length > 0 && (
            <>
              <Alert color="orange" variant="light" title={`${result.problems.length} row${result.problems.length === 1 ? '' : 's'} could not be imported`}>
                Correct them in the file and import it again; items already imported are skipped then.
              </Alert>
              <Table.ScrollContainer minWidth={0}>
                <Table verticalSpacing={4} striped>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Row</Table.Th>
                      <Table.Th>Title</Table.Th>
                      <Table.Th>Problem</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {result.problems.map((p) => (
                      <Table.Tr key={`${p.row}-${p.message}`} data-testid="import-problem">
                        <Table.Td>{p.row}</Table.Td>
                        <Table.Td>{p.title ?? '–'}</Table.Td>
                        <Table.Td>{p.message}</Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            </>
          )}
          <Group justify="flex-end">
            <Button onClick={onClose}>Close</Button>
          </Group>
        </Stack>
      )}
    </Modal>
  )
}
