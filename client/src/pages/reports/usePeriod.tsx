import { useState } from 'react'
import { Group, SegmentedControl, Stack, TextInput } from '@mantine/core'
import { useToday } from '../../hooks/useToday'
import { showDate } from '../../loans/loanRules'
import { presetPeriod, type Period, type PeriodPreset } from '../../reports/reports'

/** UC-17 step 2: the period of a report – last 30 days, this year, everything, or two dates. */
export function usePeriod(initial: Exclude<PeriodPreset, 'CUSTOM'> = 'ALL') {
  const today = useToday()
  const [preset, setPreset] = useState<PeriodPreset>(initial)
  const [custom, setCustom] = useState<Period>({ from: null, to: null })
  const period = preset === 'CUSTOM' ? custom : presetPeriod(preset, today)
  const label =
    !period.from && !period.to
      ? 'all time'
      : `${period.from ? showDate(period.from) : '…'} – ${period.to ? showDate(period.to) : '…'}`
  const picker = (
    <Stack gap="xs">
      <SegmentedControl
        value={preset}
        onChange={(v) => setPreset(v as PeriodPreset)}
        data={[
          { value: 'LAST_30', label: 'Last 30 days' },
          { value: 'THIS_YEAR', label: 'This year' },
          { value: 'ALL', label: 'All time' },
          { value: 'CUSTOM', label: 'Dates' },
        ]}
        aria-label="Period"
        size="xs"
        style={{ alignSelf: 'flex-start', maxWidth: '100%' }}
      />
      {preset === 'CUSTOM' && (
        <Group gap="xs" grow>
          <TextInput
            type="date"
            label="From"
            value={custom.from ?? ''}
            onChange={(e) => setCustom({ ...custom, from: e.currentTarget.value || null })}
          />
          <TextInput
            type="date"
            label="To"
            value={custom.to ?? ''}
            onChange={(e) => setCustom({ ...custom, to: e.currentTarget.value || null })}
          />
        </Group>
      )}
    </Stack>
  )
  return { period, label, picker }
}

