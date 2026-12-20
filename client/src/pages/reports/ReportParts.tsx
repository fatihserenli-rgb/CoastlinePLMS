import type { ReactNode } from 'react'
import { ActionIcon, Card, Group, Stack, Text, Title, Tooltip } from '@mantine/core'
import { Link } from 'react-router'
import { IconPrinter } from '@tabler/icons-react'

/** The frame of a report (ReportView): title, what it shows, the selection and printing. */
export function ReportCard({
  title,
  description,
  controls,
  children,
  testId,
}: {
  title: string
  description: string
  controls?: ReactNode
  children: ReactNode
  testId: string
}) {
  return (
    <Card withBorder padding="lg" data-testid={testId}>
      <Group justify="space-between" align="flex-start" mb="xs" wrap="nowrap">
        <div>
          <Title order={3}>{title}</Title>
          <Text size="sm" c="dimmed">
            {description}
          </Text>
        </div>
        <Tooltip label="Print the report">
          <ActionIcon variant="subtle" size="lg" onClick={() => window.print()} aria-label="Print" data-no-print>
            <IconPrinter size={20} />
          </ActionIcon>
        </Tooltip>
      </Group>
      {controls && (
        <Stack gap="xs" my="md" data-no-print>
          {controls}
        </Stack>
      )}
      {children}
    </Card>
  )
}

/** UC-3a: no data for the selection – an empty report that says so. */
export function EmptyReport({ children }: { children: ReactNode }) {
  return (
    <Text size="sm" c="dimmed" py="lg" ta="center" data-testid="empty-report">
      {children}
    </Text>
  )
}

/** A number with its label (inventory, summaries); with {@code to} it opens the view behind the number. */
export function Figure({
  label,
  value,
  testId,
  alert,
  to,
}: {
  label: string
  value: ReactNode
  testId: string
  alert?: boolean
  to?: string
}) {
  const content = (
    <>
      <Text fz={24} fw={700} c={alert ? 'red.7' : 'navy.8'}>
        {value}
      </Text>
      <Text size="sm" c="dimmed">
        {label}
      </Text>
    </>
  )
  return to ? (
    <Card withBorder padding="sm" data-testid={testId} component={Link} to={to}>
      {content}
    </Card>
  ) : (
    <Card withBorder padding="sm" data-testid={testId}>
      {content}
    </Card>
  )
}
