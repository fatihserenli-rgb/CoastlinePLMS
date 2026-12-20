import { useState } from 'react'
import { Alert, Anchor, Button, Stack, TextInput } from '@mantine/core'
import { useForm } from '@mantine/form'
import { Link } from 'react-router'
import { ErrorAlert } from '../../components/ErrorAlert'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { api } from '../../lib/http'
import { AuthLayout } from './AuthLayout'

/** Boundary object PasswordResetForm, part 1: request the link (UC-22, FR-71). */
export function ForgotPasswordPage() {
  const online = useOnlineStatus()
  const [error, setError] = useState<unknown>(null)
  const [sentMessage, setSentMessage] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const form = useForm({
    initialValues: { email: '' },
    validate: { email: (v) => (/^\S+@\S+\.\S+$/.test(v.trim()) ? null : 'Enter your e-mail address') },
  })

  const submit = form.onSubmit(async ({ email }) => {
    setSubmitting(true)
    setError(null)
    try {
      const r = await api<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: { email: email.trim() },
      })
      setSentMessage(r.message)
    } catch (e) {
      setError(e)
    } finally {
      setSubmitting(false)
    }
  })

  return (
    <AuthLayout title="Forgot password" subtitle="We send you a link to choose a new password.">
      {sentMessage ? (
        <Stack gap="md">
          <Alert color="teal" variant="light" data-testid="reset-sent">
            {sentMessage} The link can be used once and is valid for 30 minutes.
          </Alert>
          <Anchor component={Link} to="/login" size="sm">
            Back to login
          </Anchor>
        </Stack>
      ) : (
        <form onSubmit={submit} noValidate>
          <Stack gap="md">
            <ErrorAlert error={error} />
            <TextInput label="E-mail address" type="email" autoComplete="email" required {...form.getInputProps('email')} />
            <Button type="submit" loading={submitting} disabled={!online} fullWidth>
              Send link
            </Button>
            <Anchor component={Link} to="/login" size="sm" ta="center">
              Back to login
            </Anchor>
          </Stack>
        </form>
      )}
    </AuthLayout>
  )
}
