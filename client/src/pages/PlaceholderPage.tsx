import { Badge, Card, Stack, Text, Title } from '@mantine/core'
import type { NavItem } from '../app/navigation'

/** Placeholder for a view that is implemented in a later roadmap step. */
export function PlaceholderPage({ view }: { view: NavItem }) {
  return (
    <Stack gap="lg">
      {/* On phones the title is already shown in the top bar. */}
      <Title order={2} visibleFrom="sm">
        {view.label}
      </Title>
      <Card withBorder padding="xl">
        <Stack gap="sm" align="flex-start">
          <Badge variant="light">Coming in step {view.comingInStep}</Badge>
          <Text>{view.description}</Text>
        </Stack>
      </Card>
    </Stack>
  )
}
