import { Alert, Text } from '@mantine/core'
import { modals } from '@mantine/modals'
import type { Refusal } from '../catalog/copyRules'

/** Shows why an action is not possible and what to do instead (NFR-2). */
export function showRefusal(r: Refusal) {
  modals.open({
    title: 'Not possible',
    children: (
      <Alert color="red" variant="light" data-testid="refusal">
        <Text size="sm" fw={600}>
          {r.message}
        </Text>
        <Text size="sm">{r.hint}</Text>
      </Alert>
    ),
  })
}
