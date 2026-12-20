import { useEffect, useState } from 'react'
import { Alert, Anchor, Button, Group, PasswordInput, Stack, Text, TextInput } from '@mantine/core'
import { useForm } from '@mantine/form'
import { notifications } from '@mantine/notifications'
import { Link } from 'react-router'
import { useAuth } from '../../auth/useAuth'
import { ErrorAlert } from '../../components/ErrorAlert'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { api, ApiError } from '../../lib/http'
import { AuthLayout } from './AuthLayout'

/** Boundary object LoginForm of the analysis model (UC-1, FR-1, FR-2). */
export function LoginPage() {
  const { login, state } = useAuth()
  const ended = state.status === 'anonymous' ? state : null
  const online = useOnlineStatus()
  const [error, setError] = useState<unknown>(null)
  const [submitting, setSubmitting] = useState(false)
  const [blockedSeconds, setBlockedSeconds] = useState(0)

  const form = useForm({
    initialValues: { email: '', password: '' },
    validate: {
      email: (v) => (/^\S+@\S+\.\S+$/.test(v.trim()) ? null : 'Enter your e-mail address'),
      password: (v) => (v ? null : 'Enter your password'),
    },
  })

  // Countdown while login is blocked after three wrong passwords (FR-2).
  useEffect(() => {
    if (blockedSeconds <= 0) return
    const id = setTimeout(() => setBlockedSeconds((s) => s - 1), 1000)
    return () => clearTimeout(id)
  }, [blockedSeconds])

  const submit = form.onSubmit(async ({ email, password }) => {
    setSubmitting(true)
    setError(null)
    try {
      // RedirectIfAuthenticated then opens the page that was asked for (?next=…)
      await login(email.trim(), password)
    } catch (e) {
      setError(e)
      if (e instanceof ApiError && e.code === 'LOGIN_BLOCKED') {
        setBlockedSeconds(Number(e.details.retryAfterSeconds ?? 60))
      }
    } finally {
      setSubmitting(false)
    }
  })

  const resend = async () => {
    await api('/api/auth/resend-verification', { method: 'POST', body: { email: form.values.email.trim() } })
    notifications.show({
      color: 'teal',
      title: 'E-mail sent',
      message: 'Open the link in the new confirmation e-mail to finish the registration.',
    })
  }

  const blocked = blockedSeconds > 0
  const notVerified = error instanceof ApiError && error.code === 'EMAIL_NOT_VERIFIED'

  return (
    <AuthLayout title="Log in" subtitle="Log in with the e-mail address and password of your account.">
      <form onSubmit={submit} noValidate>
        <Stack gap="md">
          {ended?.reason === 'deleted' && (
            <Alert color="teal" variant="light" title="Your account was deleted" data-testid="deleted-note">
              The account, the library and all its data were deleted, also from the automatic backups and from this
              device.
            </Alert>
          )}
          {ended?.reason === 'signed-out' && (
            <Alert color="orange" variant="light" title="This device was signed out" data-testid="signed-out-note">
              It was signed out from another device, and the library data stored on it was removed. Log in again to
              use PLMS here.
            </Alert>
          )}
          {ended?.reason === 'kept' && (
            <Alert color="blue" variant="light" title="Your session has ended" data-testid="kept-changes-note">
              {ended.pending} change{ended.pending === 1 ? '' : 's'} made on this device{' '}
              {ended.pending === 1 ? 'has' : 'have'} not been synchronised yet. {ended.pending === 1 ? 'It is' : 'They are'}{' '}
              kept: log in again with the same account to send {ended.pending === 1 ? 'it' : 'them'}.
            </Alert>
          )}
          {blocked ? (
            <ErrorAlert
              error={
                new ApiError(
                  'LOGIN_BLOCKED',
                  `Too many wrong passwords. Login is blocked for ${blockedSeconds} more seconds.`,
                  'Wait and try again, or use “Forgot password” to choose a new password.',
                  429,
                )
              }
            />
          ) : (
            <ErrorAlert error={error}>
              {notVerified && (
                <Button size="xs" variant="white" color="red" mt="xs" onClick={() => void resend()}>
                  Send the confirmation e-mail again
                </Button>
              )}
            </ErrorAlert>
          )}
          <TextInput
            label="E-mail address"
            type="email"
            autoComplete="email"
            required
            {...form.getInputProps('email')}
          />
          <PasswordInput label="Password" autoComplete="current-password" required {...form.getInputProps('password')} />
          <Group justify="flex-end">
            <Anchor component={Link} to="/forgot-password" size="sm">
              Forgot password?
            </Anchor>
          </Group>
          <Button type="submit" loading={submitting} disabled={blocked || !online} fullWidth>
            Log in
          </Button>
          <Text size="sm" ta="center">
            No account yet?{' '}
            <Anchor component={Link} to="/register">
              Create an account
            </Anchor>
          </Text>
        </Stack>
      </form>
    </AuthLayout>
  )
}
