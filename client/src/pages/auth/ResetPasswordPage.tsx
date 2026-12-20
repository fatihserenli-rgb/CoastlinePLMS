import { useState } from 'react'
import { Alert, Anchor, Button, PasswordInput, Stack } from '@mantine/core'
import { useForm } from '@mantine/form'
import { Link, useSearchParams } from 'react-router'
import { ErrorAlert } from '../../components/ErrorAlert'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { api, ApiError } from '../../lib/http'
import { AuthLayout } from './AuthLayout'
import { MIN_PASSWORD_LENGTH } from './RegisterPage'

/** Boundary object PasswordResetForm, part 2: opened from the e-mail, sets the new password (UC-22). */
export function ResetPasswordPage() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const online = useOnlineStatus()
  const [error, setError] = useState<unknown>(null)
  const [done, setDone] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const form = useForm({
    initialValues: { password: '', confirm: '' },
    validate: {
      password: (v) => (v.length >= MIN_PASSWORD_LENGTH ? null : `Use at least ${MIN_PASSWORD_LENGTH} characters`),
      confirm: (v, values) => (v === values.password ? null : 'The passwords do not match'),
    },
  })

  const submit = form.onSubmit(async ({ password }) => {
    setSubmitting(true)
    setError(null)
    try {
      await api('/api/auth/reset-password', { method: 'POST', body: { token, newPassword: password } })
      setDone(true)
    } catch (e) {
      setError(e)
    } finally {
      setSubmitting(false)
    }
  })

  const linkProblem = error instanceof ApiError && error.code.startsWith('TOKEN_')

  return (
    <AuthLayout title="Choose a new password">
      {done ? (
        <Stack gap="md">
          <Alert color="teal" variant="light" data-testid="password-changed">
            Your password has been changed. You have been logged out on all devices – log in with the new password.
          </Alert>
          <Button component={Link} to="/login">
            Log in
          </Button>
        </Stack>
      ) : (
        <form onSubmit={submit} noValidate>
          <Stack gap="md">
            <ErrorAlert error={error}>
              {linkProblem && (
                <Anchor component={Link} to="/forgot-password" size="sm" display="block" mt="xs">
                  Request a new link
                </Anchor>
              )}
            </ErrorAlert>
            <PasswordInput
              label="New password"
              description={`At least ${MIN_PASSWORD_LENGTH} characters`}
              autoComplete="new-password"
              required
              {...form.getInputProps('password')}
            />
            <PasswordInput label="Repeat new password" autoComplete="new-password" required {...form.getInputProps('confirm')} />
            <Button type="submit" loading={submitting} disabled={!online} fullWidth>
              Save new password
            </Button>
          </Stack>
        </form>
      )}
    </AuthLayout>
  )
}
