import { Group, Select, TextInput } from '@mantine/core'
import { CONDITIONS, type Condition, type CopyData } from '../../catalog/types'

/** Shelf location, condition and acquisition date of a copy (FR-12). */
export function CopyFields({
  value,
  onChange,
  errors,
}: {
  value: CopyData
  onChange: (v: CopyData) => void
  errors: Partial<Record<string, string>>
}) {
  return (
    <Group grow align="flex-start" wrap="wrap">
      <TextInput
        label="Shelf location"
        placeholder="e.g. A3"
        value={value.shelfLocation ?? ''}
        onChange={(e) => onChange({ ...value, shelfLocation: e.currentTarget.value || null })}
        error={errors.shelfLocation}
        miw={140}
      />
      <Select
        label="Condition"
        data={CONDITIONS}
        value={value.condition}
        onChange={(v) => v && onChange({ ...value, condition: v as Condition })}
        allowDeselect={false}
        error={errors.condition}
        miw={140}
      />
      <TextInput
        label="Acquired on"
        type="date"
        value={value.acquisitionDate ?? ''}
        onChange={(e) => onChange({ ...value, acquisitionDate: e.currentTarget.value || null })}
        error={errors.acquisitionDate}
        miw={160}
      />
    </Group>
  )
}
