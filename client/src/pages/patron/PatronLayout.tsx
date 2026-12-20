import { AppShell, Avatar, Container, Group, Menu, Text, ThemeIcon, UnstyledButton } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { IconBooks, IconLogout, IconSettings, IconUser, IconWifiOff } from '@tabler/icons-react'
import { NavLink as RouterLink, Outlet, useNavigate } from 'react-router'
import { useAuth, useMe } from '../../auth/useAuth'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { initials } from '../../lib/text'
import classes from './PatronLayout.module.css'

/**
 * The frame of patron self-service (FR-8, UC-20): the library, "My account" and "Catalog". A patron has no local copy
 * of the library; every page asks the server, so an internet connection is needed.
 */
export function PatronLayout() {
  const me = useMe()
  const online = useOnlineStatus()
  const { logout } = useAuth()
  const navigate = useNavigate()
  const doLogout = async () => {
    try {
      await logout()
      navigate('/login', { replace: true })
    } catch (e) {
      notifications.show({
        color: 'red',
        title: 'Could not log out',
        message: e instanceof Error ? `${e.message} Logging out needs an internet connection.` : 'Try again.',
      })
    }
  }
  return (
    <AppShell header={{ height: 60 }} padding="md">
      <AppShell.Header>
        <Container size="md" h="100%">
          <Group h="100%" justify="space-between" wrap="nowrap" gap="xs">
            <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
              <ThemeIcon size="md" radius="md">
                <IconBooks size={18} />
              </ThemeIcon>
              <Text fw={700} truncate visibleFrom="xs" data-testid="patron-library">
                {me.library.name}
              </Text>
            </Group>
            <Group gap={4} wrap="nowrap">
              <RouterLink to="/my" end className={classes.link}>
                My account
              </RouterLink>
              <RouterLink to="/my/catalog" className={classes.link}>
                Catalog
              </RouterLink>
              <Menu position="bottom-end" withinPortal>
                <Menu.Target>
                  <UnstyledButton aria-label="Account menu" ml={4}>
                    <Avatar color="navy" radius="xl" size={32}>
                      {initials(me.user.name)}
                    </Avatar>
                  </UnstyledButton>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Label>
                    <Group gap={6}>
                      <IconUser size={14} />
                      {me.user.name}
                    </Group>
                  </Menu.Label>
                  <Menu.Item leftSection={<IconSettings size={16} />} onClick={() => navigate('/my/settings')}>
                    Password
                  </Menu.Item>
                  <Menu.Item color="red" leftSection={<IconLogout size={16} />} onClick={() => void doLogout()}>
                    Log out
                  </Menu.Item>
                </Menu.Dropdown>
              </Menu>
            </Group>
          </Group>
        </Container>
      </AppShell.Header>
      <AppShell.Main>
        <Container size="md" px={0}>
          {!online && (
            <Group gap="xs" mb="md" c="orange.8" data-testid="patron-offline">
              <IconWifiOff size={18} />
              <Text size="sm">Offline – your account needs an internet connection.</Text>
            </Group>
          )}
          <Outlet />
        </Container>
      </AppShell.Main>
    </AppShell>
  )
}
