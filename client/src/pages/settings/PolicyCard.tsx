import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Alert, Badge, Button, Card, Group, Loader, NumberInput, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { IconEdit, IconInfoCircle } from '@tabler/icons-react'
import type { LibraryPolicy } from '../../auth/types'
import { policyChanges, validatePolicy, type PolicyInput } from '../../library/policyRules'
import { formatAmount } from '../../lib/format'
import { db, type StoredPolicy } from '../../sync/db'
import { usePendingIds, useSyncEngine } from '../../sync/useSync'

interface Field {
  key: keyof LibraryPolicy
  label: string
  description: string
  unit: 'days' | 'TL' | 'loans' | 'times'
}

const FIELDS: Field[] = [
  { key: 'loanPeriodDays', label: 'Loan period', description: 'How long a copy may be kept', unit: 'days' },
  { key: 'maxRenewals', label: 'Maximum renewals', description: 'How often a loan can be renewed (0 = never)', unit: 'times' },
  { key: 'borrowingLimit', label: 'Borrowing limit', description: 'Active loans per patron at the same time', unit: 'loans' },
  { key: 'dailyFineRate', label: 'Daily fine rate', description: 'Late fine per day (0 = no late fines)', unit: 'TL' },
  { key: 'gracePeriodDays', label: 'Grace period', description: 'Days after the due date without a fine', unit: 'days' },
  { key: 'maxFinePerLoan', label: 'Maximum fine per loan', description: 'The late fine of one loan stops here', unit: 'TL' },
  {
    key: 'blockingThreshold',
    label: 'Blocking threshold',
    description: 'Unpaid fines above this amount block the patron',
    unit: 'TL',
  },
  { key: 'holdPeriodDays', label: 'Hold period', description: 'How long a returned copy is kept for a reservation', unit: 'days' },
  { key: 'reminderDays', label: 'Reminder before due date', description: 'Days before the due date (0 = on the day)', unit: 'days' },
  {
    key: 'readingReminderDays',
    label: 'Reading reminder interval',
    description: 'Remind after this many days without progress',
    unit: 'days',
  },
]

function show(f: Field, v: number): string {
  if (f.unit === 'TL') return formatAmount(v)
  if (f.unit === 'times') return String(v)
  return `${v} ${f.unit === 'days' ? (v === 1 ? 'day' : 'days') : v === 1 ? 'loan' : 'loans'}`
}

/** UC-18 Configure Library Policy (FR-65, NFR-11): the policy, editable also offline. */
export function PolicyCard() {
  // from the local copy: always up to date, also offline (updated by the synchronisation)
  const policy = useLiveQuery(() => db.policy.toCollection().first(), [])
  const pending = usePendingIds()
  const [editing, setEditing] = useState(false)

  return (
    <Card withBorder padding="lg" data-testid="policy-card">
      <Group justify="space-between" mb="md">
        <Group gap="xs">
          <Title order={4}>Library policy</Title>
          {policy && pending.has(policy.id) && (
            <Badge variant="light" color="orange">
              Not synchronised
            </Badge>
          )}
        </Group>
        {policy && !editing && (
          <Button size="xs" variant="light" leftSection={<IconEdit size={16} />} onClick={() => setEditing(true)}>
            Edit
          </Button>
        )}
      </Group>
      {!policy ? (
        <Group gap="xs">
          <Loader size="sm" />
          <Text size="sm" c="dimmed">
            Waiting for the first synchronisation…
          </Text>
        </Group>
      ) : editing ? (
        <PolicyForm policy={policy} onDone={() => setEditing(false)} />
      ) : (
        <Table striped withRowBorders={false}>
          <Table.Tbody>
            {FIELDS.map((f) => (
              <Table.Tr key={f.key}>
                <Table.Td>{f.label}</Table.Td>
                <Table.Td ta="right" fw={600}>
                  {show(f, policy[f.key])}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
    </Card>
  )
}

function PolicyForm({ policy, onDone }: { policy: StoredPolicy; onDone: () => void }) {
  const engine = useSyncEngine()
  const [values, setValues] = useState<PolicyInput>(() => {
    const v = {} as PolicyInput
    for (const f of FIELDS) v[f.key] = policy[f.key]
    return v
  })
  const [triedToSave, setTriedToSave] = useState(false)
  const errors = triedToSave ? validatePolicy(values) : {}

  const save = async () => {
    setTriedToSave(true)
    if (Object.keys(validatePolicy(values)).length > 0) return
    const changes = policyChanges(policy, values as LibraryPolicy)
    if (Object.keys(changes).length > 0) {
      await engine.enqueue('UpdatePolicy', { id: policy.id, changes })
      notifications.show({
        color: 'teal',
        title: 'Policy saved',
        message: 'The new values apply to loans, reservations and fines created from now on.',
      })
    }
    onDone()
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <Stack gap="md">
        <Alert color="blue" variant="light" icon={<IconInfoCircle size={18} />}>
          Changes apply to loans, reservations and fines created after the change. Existing loans keep the rules they
          were made with (FR-65).
        </Alert>
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
          {FIELDS.map((f) => (
            <NumberInput
              key={f.key}
              label={f.label}
              description={f.description}
              value={values[f.key] ?? ''}
              onChange={(v) => setValues((x) => ({ ...x, [f.key]: v === '' ? null : Number(v) }))}
              error={errors[f.key]}
              suffix={f.unit === 'TL' ? ' TL' : undefined}
              rightSection={f.unit === 'days' ? <Text size="xs" c="dimmed">days</Text> : undefined}
              rightSectionWidth={f.unit === 'days' ? 44 : undefined}
              allowDecimal={f.unit === 'TL'}
              decimalScale={f.unit === 'TL' ? 2 : undefined}
              allowNegative={false}
              min={0}
            />
          ))}
        </SimpleGrid>
        {Object.keys(errors).length > 0 && (
          <Alert color="red" variant="light" role="alert">
            Some values are not valid. Correct the marked fields and save again.
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit">Save policy</Button>
        </Group>
      </Stack>
    </form>
  )
}
