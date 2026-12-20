import { Badge } from '@mantine/core'
import { useOnlineStatus } from '../hooks/useOnlineStatus'

/** Shows whether the device is online or offline (Figure 3.19). */
export function ConnectionBadge() {
  const online = useOnlineStatus()
  return (
    <Badge variant="light" color={online ? 'teal' : 'orange'} size="sm" data-testid="connection-badge">
      {online ? 'online' : 'offline'}
    </Badge>
  )
}
