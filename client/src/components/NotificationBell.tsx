import { useEffect, useRef, useState } from 'react'
import { ActionIcon, Badge, Button, Drawer, Group, Indicator, Stack, Text, ThemeIcon, UnstyledButton } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { notifications as toasts } from '@mantine/notifications'
import {
  IconAlertTriangle,
  IconBell,
  IconBellCheck,
  IconBox,
  IconClockHour4,
  IconClockX,
  IconMail,
  IconMailOff,
} from '@tabler/icons-react'
import { useNavigate } from 'react-router'
import { formatDateTime } from '../lib/format'
import { NOTIFICATION_COLOR, NOTIFICATION_LABEL, type AppNotification, type NotificationType } from '../notifications/types'
import { emailNote, useNotifications, useUnreadCount } from '../notifications/useNotifications'
import { takeAnnounced } from '../progress/useProgress'
import { db } from '../sync/db'
import { useSyncEngine, useSyncStatus } from '../sync/useSync'

const ICON: Record<NotificationType, typeof IconBell> = {
  DUE_SOON: IconClockHour4,
  OVERDUE: IconAlertTriangle,
  RESERVATION_READY: IconBellCheck,
  HOLD_EXPIRED: IconClockX,
  LOW_STOCK: IconBox,
  READING_REMINDER: IconBell,
  MILESTONE: IconBell,
}

/**
 * The notifications inside the application (FR-53): a bell with the number of unread notifications and the
 * notification list, in which they are marked as read. A notification that arrives while the app is open is also shown
 * briefly at the edge of the screen.
 */
export function NotificationBell() {
  const [open, setOpen] = useState(false)
  const unread = useUnreadCount()
  const list = useNotifications()
  const engine = useSyncEngine()
  const navigate = useNavigate()
  const wide = useMediaQuery('(min-width: 48em)', true)
  useArrivalToasts(list)

  const markRead = (ids: string[]) => ids.length && void engine.enqueue('MarkNotificationsRead', { ids })
  const openOne = (n: AppNotification) => {
    if (!n.read) markRead([n.id])
    setOpen(false)
    navigate(n.link)
  }
  const unreadIds = (list ?? []).filter((n) => !n.read).map((n) => n.id)

  return (
    <>
      <Indicator label={unread > 99 ? '99+' : unread} size={16} color="red" disabled={unread === 0} offset={4}>
        <ActionIcon
          variant="subtle"
          color="gray"
          size="lg"
          onClick={() => setOpen(true)}
          aria-label={unread ? `Notifications (${unread} unread)` : 'Notifications'}
          data-testid="notification-bell"
        >
          <IconBell size={22} stroke={1.7} />
        </ActionIcon>
      </Indicator>
      <Drawer
        opened={open}
        onClose={() => setOpen(false)}
        position={wide ? 'right' : 'bottom'}
        size={wide ? 420 : '85%'}
        title={
          <Group gap="xs">
            <Text fw={600}>Notifications</Text>
            {unread > 0 && (
              <Badge color="red" variant="light" size="sm" data-testid="unread-count">
                {unread} unread
              </Badge>
            )}
          </Group>
        }
        zIndex={300}
        radius={wide ? 0 : 'lg'}
      >
        <Stack gap="xs" data-testid="notification-list">
          {unreadIds.length > 0 && (
            <Group justify="flex-end">
              <Button size="xs" variant="subtle" onClick={() => markRead(unreadIds)}>
                Mark all as read
              </Button>
            </Group>
          )}
          {list && list.length === 0 && (
            <Text size="sm" c="dimmed" ta="center" py="xl" data-testid="no-notifications">
              No notifications yet. Due dates, overdue loans, reservations and low stock are checked every hour.
            </Text>
          )}
          {(list ?? []).map((n) => (
            <NotificationRow key={n.id} n={n} onOpen={() => openOne(n)} />
          ))}
        </Stack>
      </Drawer>
    </>
  )
}

function NotificationRow({ n, onOpen }: { n: AppNotification; onOpen: () => void }) {
  const Icon = ICON[n.type]
  const mail = emailNote(n)
  return (
    <UnstyledButton
      onClick={onOpen}
      p="sm"
      style={{
        borderRadius: 8,
        border: '1px solid var(--mantine-color-gray-3)',
        background: n.read ? undefined : 'var(--mantine-color-blue-0)',
      }}
      data-testid="notification-row"
      data-unread={!n.read || undefined}
    >
      <Group align="flex-start" wrap="nowrap" gap="sm">
        <ThemeIcon color={NOTIFICATION_COLOR[n.type]} variant="light" radius="xl" size="lg">
          <Icon size={18} />
        </ThemeIcon>
        <Stack gap={2} style={{ flex: 1, minWidth: 0 }}>
          <Group justify="space-between" gap="xs" wrap="nowrap">
            <Text size="xs" fw={600} c={NOTIFICATION_COLOR[n.type]} tt="uppercase">
              {NOTIFICATION_LABEL[n.type]}
            </Text>
            <Text size="xs" c="dimmed">
              {formatDateTime(n.createdOn)}
            </Text>
          </Group>
          <Text size="sm" fw={n.read ? 400 : 600}>
            {n.message}
          </Text>
          {mail && (
            <Group gap={4} wrap="nowrap">
              {n.emailStatus === 'SENT' ? <IconMail size={14} /> : <IconMailOff size={14} />}
              <Text size="xs" c={n.emailStatus === 'FAILED' ? 'red' : 'dimmed'} data-testid="email-note">
                {mail}
              </Text>
            </Group>
          )}
        </Stack>
      </Group>
    </UnstyledButton>
  )
}

/**
 * Notifications that arrive while the app is open are also shown briefly at the edge of the screen. Several at once
 * (e.g. a return that makes a reservation ready) are shown as one message, so that they do not cover the screen.
 * The first download of the library to a new device brings the old notifications: they are not "arriving" and only
 * appear in the list (step 16).
 */
function useArrivalToasts(list: AppNotification[] | undefined) {
  const known = useRef<Set<string> | null>(null)
  const { lastSyncedAt } = useSyncStatus()
  /** null: not known yet; true: this device has never downloaded the library – until the first download is done */
  const firstDownload = useRef<boolean | null>(null)
  useEffect(() => {
    void db.getMeta<number>('lastVersion').then((v) => {
      if (firstDownload.current === null) firstDownload.current = !v
    })
  }, [])
  useEffect(() => {
    if (!lastSyncedAt || !firstDownload.current) return
    // everything the first download brought is known – also what the list has not shown yet
    void db.notifications
      .toCollection()
      .primaryKeys()
      .then((ids) => {
        known.current = new Set([...(known.current ?? []), ...ids])
        firstDownload.current = false
      })
  }, [lastSyncedAt])
  useEffect(() => {
    if (!list) return
    if (known.current === null) {
      known.current = new Set(list.map((n) => n.id)) // what was there when the app started
      return
    }
    const fresh = list.filter((n) => !known.current!.has(n.id))
    fresh.forEach((n) => known.current!.add(n.id))
    if (firstDownload.current !== false) return
    // a milestone that this device showed when the session was logged is not shown again (it stays in the list)
    const unread = fresh.filter((n) => !n.read && !(n.type === 'MILESTONE' && takeAnnounced(n.mediaItemId)))
    if (unread.length === 1) {
      const n = unread[0]
      toasts.show({ color: NOTIFICATION_COLOR[n.type], title: NOTIFICATION_LABEL[n.type], message: n.message, autoClose: 6000 })
    } else if (unread.length > 1) {
      toasts.show({

        color: 'blue',
        title: `${unread.length} new notifications`,
        message: unread.map((n) => NOTIFICATION_LABEL[n.type]).join(' · ') + ' – open the bell to see them.',
        autoClose: 6000,
      })
    }
  }, [list])
}
