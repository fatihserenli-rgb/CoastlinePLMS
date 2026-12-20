import { useState } from 'react'
import {
  ActionIcon,
  AppShell,
  Drawer,
  Group,
  NavLink as MantineNavLink,
  Stack,
  Text,
  ThemeIcon,
  Title,
  UnstyledButton,
} from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { IconBooks, IconDots } from '@tabler/icons-react'
import { Link, Outlet, useLocation } from 'react-router'
import { ConnectionBadge } from '../components/ConnectionBadge'
import { NotificationBell } from '../components/NotificationBell'
import { UserMenu } from '../components/UserMenu'
import { SyncStatusBar } from '../sync/SyncStatusBar'
import { findView, mainViews, moreViews, phoneBarPaths, scanView, type NavItem } from './navigation'
import classes from './AppLayout.module.css'

/** Wide screens get the side menu, phones the bottom bar (NFR-3, NFR-30). */
export const WIDE_SCREEN_QUERY = '(min-width: 48em)'

export function AppLayout() {
  const wide = useMediaQuery(WIDE_SCREEN_QUERY, true)
  const { pathname } = useLocation()
  const [moreOpen, setMoreOpen] = useState(false)
  const current = findView(pathname)
  const moreActive = moreViews.some((v) => isActive(v, pathname))

  // One shell for both sizes: only the menus change, so the page itself (with an open dialog or a half-filled form)
  // stays mounted when the window is resized or the device is turned.
  return (
    <AppShell
      navbar={wide ? { width: 240, breakpoint: 0 } : undefined}
      header={wide ? undefined : { height: 56 }}
      footer={wide ? undefined : { height: 68 }}
      padding={wide ? 'xl' : 'md'}
    >
      {wide ? (
        <AppShell.Navbar p="md" data-testid="side-menu">
          <AppShell.Section mb="lg">
            <Group justify="space-between" wrap="nowrap">
              <Brand />
              <NotificationBell />
            </Group>
          </AppShell.Section>
          <AppShell.Section grow>
            <Stack gap={4}>
              {mainViews.map((view) => (
                <MantineNavLink
                  key={view.path}
                  component={Link}
                  to={view.path}
                  label={view.label}
                  leftSection={view.icon}
                  active={isActive(view, pathname)}
                  variant="filled"
                  className={classes.sideLink}
                />
              ))}
            </Stack>
          </AppShell.Section>
          <AppShell.Section>
            <Stack gap="sm">
              <UserMenu />
              <Group justify="space-between">
                <Text size="xs" c="dimmed">
                  Coastline Software
                </Text>
                <ConnectionBadge />
              </Group>
            </Stack>
          </AppShell.Section>
        </AppShell.Navbar>
      ) : (
        <AppShell.Header px="md">
          <Group h="100%" justify="space-between" wrap="nowrap">
            <Title order={3} lineClamp={1}>
              {current?.path === '/' ? 'My library' : (current?.label ?? 'PLMS')}
            </Title>
            <Group gap="xs" wrap="nowrap">
              <ConnectionBadge />
              <NotificationBell />
              <UserMenu compact />
            </Group>
          </Group>
        </AppShell.Header>
      )}

      <AppShell.Main className={wide ? classes.main : undefined}>
        <SyncStatusBar />
        <Outlet />
      </AppShell.Main>

      {!wide && (
        <AppShell.Footer data-testid="bottom-bar" className={classes.bottomBar}>
          <Group h="100%" justify="space-around" wrap="nowrap" gap={0}>
            {mainViews
              .filter((v) => phoneBarPaths.includes(v.path))
              .slice(0, 2)
              .map((v) => (
                <BarItem key={v.path} view={v} active={isActive(v, pathname)} />
              ))}
            <ActionIcon
              component={Link}
              to={scanView.path}
              size={56}
              radius="xl"
              aria-label="Scan"
              className={classes.scanButton}
            >
              {scanView.icon}
            </ActionIcon>
            {mainViews
              .filter((v) => phoneBarPaths.includes(v.path))
              .slice(2)
              .map((v) => (
                <BarItem key={v.path} view={v} active={isActive(v, pathname)} />
              ))}
            <UnstyledButton
              className={classes.barItem}
              data-active={moreActive || undefined}
              onClick={() => setMoreOpen(true)}
              aria-label="More"
            >
              <IconDots size={20} stroke={1.7} />
              <Text size="xs">More</Text>
            </UnstyledButton>
          </Group>
        </AppShell.Footer>
      )}

      <Drawer
        opened={moreOpen && !wide}
        onClose={() => setMoreOpen(false)}
        position="bottom"
        size={moreViews.length * 48 + 100}
        title="More"
        zIndex={300}
        radius="lg"
      >
        <Stack gap={4} pb="md">
          {moreViews.map((view) => (
            <MantineNavLink
              key={view.path}
              component={Link}
              to={view.path}
              label={view.label}
              leftSection={view.icon}
              active={isActive(view, pathname)}
              onClick={() => setMoreOpen(false)}
            />
          ))}
        </Stack>
      </Drawer>
    </AppShell>
  )
}

function isActive(view: NavItem, pathname: string) {
  return findView(pathname)?.path === view.path
}

function Brand() {
  return (
    <Group gap="xs" wrap="nowrap">
      <ThemeIcon size="lg" radius="md">
        <IconBooks size={20} />
      </ThemeIcon>
      <Title order={4}>PLMS</Title>
    </Group>
  )
}

function BarItem({ view, active }: { view: NavItem; active: boolean }) {
  return (
    <UnstyledButton component={Link} to={view.path} className={classes.barItem} data-active={active || undefined}>
      {view.icon}
      <Text size="xs">{view.path === '/' ? 'Home' : view.label}</Text>
    </UnstyledButton>
  )
}
