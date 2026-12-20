import { useEffect, useRef, useState } from 'react'
import { Anchor, Button, Group, Loader, Stack, Text, ThemeIcon } from '@mantine/core'
import { IconCircleCheck } from '@tabler/icons-react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '../../auth/useAuth'
import { ErrorAlert } from '../../components/ErrorAlert'
import { AuthLayout } from './AuthLayout'

/** Opened from the confirmation e-mail: confirms the address and logs the user in (UC-21 step 5). */
export function VerifyEmailPage() {
  const { verifyEmail } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const [result, setResult] = useState<'pending' | 'ok' | unknown>('pending')
  const started = useRef(false)

  useEffect(() => {
    // The link works only once, so it must not be sent twice (React runs effects twice in development).
    if (started.current) return
    started.current = true
    verifyEmail(token).then(
      () => setResult('ok'),
      (e: unknown) => setResult(e),
    )
  }, [token, verifyEmail])

  return (
    <AuthLayout title="Confirm e-mail address">
      {result === 'pending' ? (
        <Group gap="sm">
          <Loader size="sm" />
          <Text>Confirming your e-mail address…</Text>
        </Group>
      ) : result === 'ok' ? (
        <Stack gap="md" align="flex-start" data-testid="verified">
          <ThemeIcon size={48} radius="xl" variant="light" color="teal">
            <IconCircleCheck size={28} />
          </ThemeIcon>
          <Text>Your e-mail address is confirmed and you are logged in. Your library is ready.</Text>
          <Button onClick={() => navigate('/', { replace: true })}>Open my library</Button>
        </Stack>
      ) : (
        <Stack gap="md">
          <ErrorAlert error={result} />
          <Anchor component={Link} to="/login" size="sm">
            Go to the login page
          </Anchor>
        </Stack>
      )}
    </AuthLayout>
  )
}
