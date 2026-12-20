import { useMemo } from 'react'
import { Select } from '@mantine/core'
import { matchesPatron } from '../patrons/usePatrons'
import type { Patron } from '../patrons/types'

interface Props {
  patrons: Patron[]
  value: string | null
  onChange: (id: string | null) => void
  autoFocus?: boolean
}

/**
 * Choosing the patron for a loan or a reservation: searchable by name, e-mail or phone. Deactivated patrons are listed
 * last, so that the refusal can be shown (UC-7 3a).
 */
export function PatronSelect({ patrons, value, onChange, autoFocus }: Props) {
  const options = useMemo(
    () =>
      [...patrons]
        .sort((a, b) => Number(a.status === 'DEACTIVATED') - Number(b.status === 'DEACTIVATED'))
        .map((p) => ({ value: p.id, label: p.status === 'DEACTIVATED' ? `${p.name} (deactivated)` : p.name })),
    [patrons],
  )
  return (
    <Select
      label="Patron"
      placeholder="Search by name, e-mail or phone"
      data={options}
      value={value}
      onChange={onChange}
      searchable
      nothingFoundMessage="No patron matches"
      filter={({ options: all, search }) =>
        all.filter((o) => {
          const p = patrons.find((x) => x.id === (o as { value: string }).value)
          return !!p && matchesPatron(p, search)
        })
      }
      data-autofocus={autoFocus || undefined}
      comboboxProps={{ withinPortal: true }}
    />
  )
}
