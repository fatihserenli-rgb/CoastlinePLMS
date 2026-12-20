import { Avatar, Group, Menu, Text, UnstyledButton } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { IconLogout, IconSettings } from '@tabler/icons-react'
import { Link, useNavigate } from 'react-router'
import { useMe } from '../auth/useAuth'
import { useGuardedLogout } from '../sync/useGuardedLogout'
import { initials } from '../lib/text'

/** Avatar with the name of the logged-in user, settings and logout (FR-72). */
export function UserMenu({ compact = false }: { compact?: boolean }) {
  const me = useMe()
  const logout = useGuardedLogout()
  const navigate = useNavigate()

  const doLogout = async () => {
    try {
      if (await logout()) navigate('/login', { replace: true })
    } catch (e) {
      notifications.show({
        color: 'red',
        title: 'Could not log out',
        message: e instanceof Error ? `${e.message} Logging out needs an internet connection.` : 'Try again.',
      })
    }
  }

  return (
    <Menu position={compact ? 'bottom-end' : 'top-start'} width={220} withinPortal>
      <Menu.Target>
        <UnstyledButton aria-label="Account menu" data-testid="user-menu">
          <Group gap="xs" wrap="nowrap">
            <Avatar color="navy" variant="filled" radius="xl" size={compact ? 34 : 32}>
              {initials(me.user.name)}
            </Avatar>
            {!compact && (
              <div style={{ minWidth: 0 }}>
                <Text size="sm" fw={600} truncate>
                  {me.user.name}
                </Text>
                <Text size="xs" c="dimmed" truncate>
                  {me.user.email}
                </Text>
              </div>
            )}
          </Group>
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>{me.library.name}</Menu.Label>
        <Menu.Item component={Link} to="/settings" leftSection={<IconSettings size={16} />}>
          Settings
        </Menu.Item>
        <Menu.Item color="red" leftSection={<IconLogout size={16} />} onClick={() => void doLogout()}>
          Log out
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  )
}
