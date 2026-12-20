import { Stack, Title } from '@mantine/core'
import { ChangePasswordCard } from '../SettingsPage'

/** FR-3 for a patron: the password of the patron login. */
export function PatronSettingsPage() {
  return (
    <Stack gap="lg">
      <Title order={2}>Password</Title>
      <ChangePasswordCard />
    </Stack>
  )
}
