/** Notifications as the server sends them (server: NotificationSync.NotificationView). */

export type NotificationType =
  | 'DUE_SOON'
  | 'OVERDUE'
  | 'RESERVATION_READY'
  | 'HOLD_EXPIRED'
  | 'LOW_STOCK'
  | 'READING_REMINDER'
  | 'MILESTONE'

export interface AppNotification {
  id: string
  type: NotificationType
  message: string
  createdOn: string
  read: boolean
  /** where the notification leads in the app */
  link: string
  loanId: string | null
  reservationId: string | null
  mediaItemId: string | null
  patronId: string | null
  /** FR-54: SENT, FAILED, NO_ADDRESS, or null (no reminder e-mail) */
  emailStatus: 'SENT' | 'FAILED' | 'NO_ADDRESS' | null
  emailTo: string | null
  emailError: string | null
  version: number
}

export const NOTIFICATION_LABEL: Record<NotificationType, string> = {
  DUE_SOON: 'Due soon',
  OVERDUE: 'Overdue',
  RESERVATION_READY: 'Reservation ready',
  HOLD_EXPIRED: 'Hold expired',
  LOW_STOCK: 'Low stock',
  READING_REMINDER: 'Reading reminder',
  MILESTONE: 'Milestone',
}

export const NOTIFICATION_COLOR: Record<NotificationType, string> = {
  DUE_SOON: 'orange',
  OVERDUE: 'red',
  RESERVATION_READY: 'violet',
  HOLD_EXPIRED: 'gray',
  LOW_STOCK: 'yellow',
  READING_REMINDER: 'blue',
  MILESTONE: 'teal',
}
