import { useMemo, useState } from 'react'
import { Alert, Loader, Modal, Select, Stack, Text } from '@mantine/core'
import { useLiveQuery } from 'dexie-react-hooks'
import { fold } from '../../catalog/search'
import { creatorOf, type Copy, type MediaItem } from '../../catalog/types'
import { showDate } from '../../loans/loanRules'
import { copyLabel, loanRows, type LoanRow } from '../../loans/useLoans'
import { db } from '../../sync/db'
import { LendDialog } from '../loans/LendDialog'
import { ReturnDialog } from '../loans/ReturnDialog'
import { ReserveDialog } from '../reservations/ReserveDialog'

/**
 * "Lend" of the dashboard (Figure 3.16): find the item by title, author or ISBN, then the lending dialog opens for its
 * first available copy – or for a copy held for a reservation (UC-7).
 */
export function QuickLend({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const [picked, setPicked] = useState<{ item: MediaItem; copy: Copy; number: number } | null>(null)
  const [reserving, setReserving] = useState<{ item: MediaItem; patronId: string } | null>(null)
  const options = useLiveQuery(async () => {
    if (!opened) return null
    const [items, copies] = await Promise.all([db.items.toArray(), db.copies.toArray()])
    const byItem = new Map<string, Copy[]>()
    for (const c of copies) byItem.set(c.mediaItemId, [...(byItem.get(c.mediaItemId) ?? []), c])
    return items
      .map((item) => {
        const own = (byItem.get(item.id) ?? []).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        const available = own.filter((c) => c.status === 'AVAILABLE').length
        const held = own.filter((c) => c.status === 'HELD').length
        return { item, own, available, held }
      })
      .filter((o) => o.available + o.held > 0)
      .sort((a, b) => a.item.title.localeCompare(b.item.title))
  }, [opened])

  const choose = (id: string | null) => {
    const o = options?.find((x) => x.item.id === id)
    if (!o) return
    const copy = o.own.find((c) => c.status === 'AVAILABLE') ?? o.own.find((c) => c.status === 'HELD')!
    setPicked({ item: o.item, copy, number: o.own.indexOf(copy) + 1 })
    onClose()
  }

  return (
    <>
      <Modal opened={opened} onClose={onClose} title="Lend a copy" size="lg">
        {!options ? (
          <Loader />
        ) : options.length === 0 ? (
          <Alert color="orange" variant="light">
            No copy is available to lend at the moment.
          </Alert>
        ) : (
          <Stack gap="xs">
            <ItemSearch
              options={(options ?? []).map((o) => ({
                value: o.item.id,
                label: `${o.item.title}${creatorOf(o.item) ? ` – ${creatorOf(o.item)}` : ''} · ${
                  o.available ? `${o.available} available` : `${o.held} held for a reservation`
                }`,
                search: fold([o.item.title, creatorOf(o.item), o.item.isbn ?? ''].join(' ')),
              }))}
              onPick={choose}
            />
            <Text size="xs" c="dimmed">
              Only items with an available copy (or one held for a reservation) are listed.
            </Text>
          </Stack>
        )}
      </Modal>
      {picked && (
        <LendDialog
          item={picked.item}
          copy={picked.copy}
          copyNumber={picked.number}
          opened
          onClose={() => setPicked(null)}
          onReserve={(patronId) => setReserving({ item: picked.item, patronId })}
        />
      )}
      {reserving && (
        <ReserveDialog item={reserving.item} patronId={reserving.patronId} opened onClose={() => setReserving(null)} />
      )}
    </>
  )
}

/** "Return" of the dashboard: find the loan by title or patron, then the return dialog opens (UC-8 step 1). */
export function QuickReturn({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const [returning, setReturning] = useState<LoanRow | null>(null)
  const rows = useLiveQuery(async () => {
    if (!opened) return null
    const active = (await db.loans.toArray()).filter((l) => !l.returnDate)
    return (await loanRows(db, active)).sort((a, b) => a.title.localeCompare(b.title))
  }, [opened])

  return (
    <>
      <Modal opened={opened} onClose={onClose} title="Return a copy" size="lg">
        {!rows ? (
          <Loader />
        ) : rows.length === 0 ? (
          <Alert color="gray" variant="light">
            No copy is on loan.
          </Alert>
        ) : (
          <ItemSearch
            placeholder="Search title or patron"
            options={(rows ?? []).map((r) => ({
              value: r.loan.id,
              label: `${copyLabel(r)} – ${r.patronName} (due ${showDate(r.loan.dueDate)})`,
              search: fold(`${r.title} ${r.patronName}`),
            }))}
            onPick={(id) => {
              const row = rows?.find((r) => r.loan.id === id)
              if (!row) return
              setReturning(row)
              onClose()
            }}
          />
        )}
      </Modal>
      <ReturnDialog row={returning} onClose={() => setReturning(null)} />
    </>
  )
}

function ItemSearch({
  options,
  onPick,
  placeholder = 'Search title, author or ISBN',
}: {
  options: { value: string; label: string; search: string }[]
  onPick: (id: string | null) => void
  placeholder?: string
}) {
  const data = useMemo(() => options.map(({ value, label }) => ({ value, label })), [options])
  return (
    <Select
      label={placeholder === 'Search title or patron' ? 'Loan' : 'Item'}
      placeholder={placeholder}
      data={data}
      searchable
      value={null}
      onChange={onPick}
      nothingFoundMessage="Nothing matches"
      filter={({ options: all, search }) => {
        const q = fold(search.trim())
        return all.filter((o) => !q || options.find((x) => x.value === (o as { value: string }).value)?.search.includes(q))
      }}
      limit={50}
      data-autofocus
      comboboxProps={{ withinPortal: true }}
    />
  )
}
