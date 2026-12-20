import type { ReactNode } from 'react'
import { Alert, Text } from '@mantine/core'
import { IconAlertCircle } from '@tabler/icons-react'
import { ApiError } from '../lib/http'

/** Shows an error with its cause and a possible next step (NFR-2). */
export function ErrorAlert({ error, children }: { error: unknown; children?: ReactNode }) {
  if (!error) return null
  const message = error instanceof Error ? error.message : 'Something went wrong.'
  const hint = error instanceof ApiError ? error.hint : 'Try again in a moment.'
  return (
    <Alert color="red" variant="light" icon={<IconAlertCircle size={18} />} role="alert" data-testid="error-alert">
      <Text fw={600} size="sm">
        {message}
      </Text>
      {hint && (
        <Text size="sm" mt={4}>
          {hint}
        </Text>
      )}
      {children}
    </Alert>
  )
}
