import { useState } from 'react'
import { Anchor, Button, PasswordInput, Stack, Text, TextInput, ThemeIcon } from '@mantine/core'
import { useForm } from '@mantine/form'
import { notifications } from '@mantine/notifications'
import { IconMailCheck } from '@tabler/icons-react'
import { Link } from 'react-router'
import { ErrorAlert } from '../../components/ErrorAlert'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { api } from '../../lib/http'
import { AuthLayout } from './AuthLayout'

export const MIN_PASSWORD_LENGTH = 8

/** Boundary object RegistrationForm of the analysis model (UC-21, FR-70). */
export function RegisterPage() {
  const online = useOnlineStatus()
  const [error, setError] = useState<unknown>(null)
  const [submitting, setSubmitting] = useState(false)
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null)

  const form = useForm({
    initialValues: { name: '', email: '', password: '', confirm: '' },
    validate: {
      name: (v) => (v.trim() ? null : 'Enter your name'),
      email: (v) => (/^\S+@\S+\.\S+$/.test(v.trim()) ? null : 'Enter a valid e-mail address'),
      password: (v) => (v.length >= MIN_PASSWORD_LENGTH ? null : `Use at least ${MIN_PASSWORD_LENGTH} characters`),
      confirm: (v, values) => (v === values.password ? null : 'The passwords do not match'),
    },
  })

  const submit = form.onSubmit(async ({ name, email, password }) => {
    setSubmitting(true)
    setError(null)
    try {
      await api('/api/auth/register', { method: 'POST', body: { name: name.trim(), email: email.trim(), password } })
      setRegisteredEmail(email.trim())
    } catch (e) {
      setError(e)
    } finally {
      setSubmitting(false)
    }
  })

  if (registeredEmail) {
    return <CheckYourMailbox email={registeredEmail} />
  }

  return (
    <AuthLayout title="Create your library" subtitle="Your account starts with an empty library.">
      <form onSubmit={submit} noValidate>
        <Stack gap="md">
          <ErrorAlert error={error} />
          <TextInput label="Name" autoComplete="name" required {...form.getInputProps('name')} />
          <TextInput label="E-mail address" type="email" autoComplete="email" required {...form.getInputProps('email')} />
          <PasswordInput
            label="Password"
            description={`At least ${MIN_PASSWORD_LENGTH} characters`}
            autoComplete="new-password"
            required
            {...form.getInputProps('password')}
          />
          <PasswordInput label="Repeat password" autoComplete="new-password" required {...form.getInputProps('confirm')} />
          <Button type="submit" loading={submitting} disabled={!online} fullWidth>
            Create account
          </Button>
          <Text size="sm" ta="center">
            Already registered?{' '}
            <Anchor component={Link} to="/login">
              Log in
            </Anchor>
          </Text>
        </Stack>
      </form>
    </AuthLayout>
  )
}

function CheckYourMailbox({ email }: { email: string }) {
  const [sending, setSending] = useState(false)
  const resend = async () => {
    setSending(true)
    try {
      await api('/api/auth/resend-verification', { method: 'POST', body: { email } })
      notifications.show({ color: 'teal', title: 'E-mail sent', message: `We have sent a new e-mail to ${email}.` })
    } finally {
      setSending(false)
    }
  }
  return (
    <AuthLayout title="Check your mailbox">
      <Stack gap="md" align="flex-start" data-testid="check-mailbox">
        <ThemeIcon size={48} radius="xl" variant="light" color="teal">
          <IconMailCheck size={28} />
        </ThemeIcon>
        <Text>
          We have sent an e-mail to <b>{email}</b>. Open the link in the e-mail to confirm your address – then your
          library is ready.
        </Text>
        <Text size="sm" c="dimmed">
          No e-mail? Look in the spam folder or send it again. The link is valid for 24 hours.
        </Text>
        <Button variant="light" loading={sending} onClick={() => void resend()}>
          Send the e-mail again
        </Button>
        <Anchor component={Link} to="/login" size="sm">
          Back to login
        </Anchor>
      </Stack>
    </AuthLayout>
  )
}
