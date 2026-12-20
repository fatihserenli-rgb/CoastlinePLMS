import type { ReactNode } from 'react'
import { Alert, Box, Card, Center, Group, Stack, Text, ThemeIcon, Title } from '@mantine/core'
import { IconBooks, IconWifiOff } from '@tabler/icons-react'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'

/** Frame of the account pages (login, registration, password reset). */
export function AuthLayout({
  title,
  subtitle,
  children,
  needsConnection = true,
}: {
  title: string
  subtitle?: string
  children: ReactNode
  /** FR-79: registration, login and password reset need an internet connection. */
  needsConnection?: boolean
}) {
  const online = useOnlineStatus()
  return (
    <Box bg="gray.0" mih="100dvh" px="md" py={48}>
      <Center>
        <Stack w="100%" maw={420} gap="lg">
          <Group gap="xs" justify="center">
            <ThemeIcon size="lg" radius="md">
              <IconBooks size={20} />
            </ThemeIcon>
            <Title order={3}>PLMS</Title>
          </Group>
          <Card withBorder padding="xl" radius="lg">
            <Stack gap="md">
              <div>
                <Title order={2}>{title}</Title>
                {subtitle && (
                  <Text c="dimmed" size="sm" mt={4}>
                    {subtitle}
                  </Text>
                )}
              </div>
              {needsConnection && !online && (
                <Alert color="orange" variant="light" icon={<IconWifiOff size={18} />} data-testid="offline-alert">
                  This device is offline. This step needs an internet connection; try again when you are online.
                </Alert>
              )}
              {children}
            </Stack>
          </Card>
          <Text size="xs" c="dimmed" ta="center">
            Personal Library Management System – Coastline Software
          </Text>
        </Stack>
      </Center>
    </Box>
  )
}
