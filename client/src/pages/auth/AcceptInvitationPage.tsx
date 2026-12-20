import { useEffect, useState } from 'react'
import { Button, Loader, PasswordInput, Stack, Text } from '@mantine/core'
import { useForm } from '@mantine/form'
import { useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '../../auth/useAuth'
import { ErrorAlert } from '../../components/ErrorAlert'
import { api } from '../../lib/http'
import { AuthLayout } from './AuthLayout'
import { MIN_PASSWORD_LENGTH } from './RegisterPage'

interface Invitation {
  name: string
  email: string
  libraryName: string
}

/** FR-8: opened from the invitation e-mail; the patron chooses a password and is logged in. */
export function AcceptInvitationPage() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const { acceptInvitation } = useAuth()
  const navigate = useNavigate()
  const [invitation, setInvitation] = useState<Invitation | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let cancelled = false
    api<Invitation>(`/api/auth/invitation?token=${encodeURIComponent(token)}`)
      .then((i) => !cancelled && setInvitation(i))
      .catch((e: unknown) => !cancelled && setError(e))
    return () => {
      cancelled = true
    }
  }, [token])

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
      await acceptInvitation(token, password)
      navigate('/my', { replace: true })
    } catch (e) {
      setError(e)
      setSubmitting(false)
    }
  })

  return (
    <AuthLayout
      title="Your library account"
      subtitle={invitation ? `${invitation.libraryName} invites you to see your loans, reservations and fines.` : undefined}
    >
      {!invitation ? (
        error ? (
          <ErrorAlert error={error} />
        ) : (
          <Loader />
        )
      ) : (
        <form onSubmit={submit} noValidate>
          <Stack gap="md">
            <Text size="sm">
              Welcome, <b>{invitation.name}</b>. Your login is <b>{invitation.email}</b>. Choose a password:
            </Text>
            <ErrorAlert error={error} />
            <PasswordInput label="Password" description={`At least ${MIN_PASSWORD_LENGTH} characters`} {...form.getInputProps('password')} />
            <PasswordInput label="Repeat password" {...form.getInputProps('confirm')} />
            <Button type="submit" loading={submitting}>
              Create my login
            </Button>
          </Stack>
        </form>
      )}
    </AuthLayout>
  )
}
