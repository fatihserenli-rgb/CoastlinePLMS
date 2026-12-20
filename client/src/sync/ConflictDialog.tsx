import { useState } from 'react'
import { Alert, Button, Card, Group, Modal, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { formatDateTime } from '../lib/format'
import { showDate } from '../loans/loanRules'
import { fieldLabel, keepMine, keepTheirs, otherChanges, showValue } from './conflicts'
import type { ConflictEntry } from './db'
import { useSyncEngine } from './useSync'

/**
 * Boundary object ConflictDialog of the analysis model (FR-81, UC-23 4a): shows both versions of every change that
 * conflicts with a change of another device; the librarian selects the one to keep.
 */
export function ConflictDialog({
  conflicts,
  opened,
  onClose,
}: {
  conflicts: ConflictEntry[]
  opened: boolean
  onClose: () => void
}) {
  return (
    <Modal opened={opened} onClose={onClose} title="Resolve conflicts" size="lg">
      <Stack gap="md">
        <Text size="sm" c="dimmed">
          These changes were made on this device while another device changed the same data. Choose the version to
          keep; until then the version of the other device is shown.
        </Text>
        {conflicts.map((c) => (
          <ConflictCard key={c.seq} conflict={c} />
        ))}
        {conflicts.length === 0 && <Text size="sm">All conflicts are resolved.</Text>}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {conflicts.length === 0 ? 'Close' : 'Decide later'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function ConflictCard({ conflict: c }: { conflict: ConflictEntry }) {
  const engine = useSyncEngine()
  const [busy, setBusy] = useState(false)
  const rest = otherChanges(c)
  const choose = async (mine: boolean) => {
    setBusy(true)
    try {
      await (mine ? keepMine(engine, c) : keepTheirs(engine, c))
      notifications.show({
        color: 'teal',
        title: 'Conflict resolved',
        message: mine ? 'The version of this device is saved.' : 'The version of the other device is kept.',
      })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card withBorder padding="md" data-testid="conflict">
      <Title order={5}>{c.summary}</Title>
      <Text size="sm" mb="sm">
        {c.message}
      </Text>
      {c.details.kind === 'EDIT' ? (
        <Table.ScrollContainer minWidth={420}>
          <Table verticalSpacing={4} withTableBorder>
            <Table.Thead>
              <Table.Tr>
                <Table.Th />
                <Table.Th>This device</Table.Th>
                <Table.Th>Other device</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {c.details.fields.map((f) => (
                <Table.Tr key={f.field} data-testid="conflict-field">
                  <Table.Td fw={600}>{fieldLabel(f.field)}</Table.Td>
                  <Table.Td>{showValue(f.field, f.mine)}</Table.Td>
                  <Table.Td>{showValue(f.field, f.theirs)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
          <Alert color="blue" variant="light" title="This device" data-testid="conflict-mine">
            Lent to <b>{c.details.myPatronName}</b> on {formatDateTime(c.createdAt)}
          </Alert>
          <Alert color="gray" variant="light" title="Other device" data-testid="conflict-theirs">
            Lent to <b>{c.details.patronName}</b> on {showDate(c.details.loanDate)}, due {showDate(c.details.dueDate)}
          </Alert>
        </SimpleGrid>
      )}
      {rest.length > 0 && (
        <Text size="xs" c="dimmed" mt="xs">
          Your other changes ({rest.map(fieldLabel).join(', ')}) did not conflict and are saved either way.
        </Text>
      )}
      {c.details.kind === 'LOAN' && (
        <Text size="xs" c="dimmed" mt="xs">
          Keeping this device&apos;s loan cancels the loan to {c.details.patronName}.
        </Text>
      )}
      <Group gap="xs" mt="sm" justify="flex-end">
        <Button size="xs" variant="default" onClick={() => void choose(false)} disabled={busy}>
          Keep the other version
        </Button>
        <Button size="xs" onClick={() => void choose(true)} loading={busy}>
          Keep this device&apos;s version
        </Button>
      </Group>
      <Text size="xs" c="dimmed" mt={4}>
        Noticed {formatDateTime(c.at)}
      </Text>
    </Card>
  )
}
