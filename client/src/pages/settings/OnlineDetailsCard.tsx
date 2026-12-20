import { useEffect, useRef, useState } from 'react'
import { Anchor, Badge, Button, Card, Group, Loader, Stack, Text, TextInput, Title } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { useLocation } from 'react-router'
import { ErrorAlert } from '../../components/ErrorAlert'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { ApiError, api } from '../../lib/http'

interface KeyStatus {
  saved: boolean
  ending: string | null
}
interface KeysOverview {
  omdb: KeyStatus
  googleBooks: KeyStatus
  googleBooksServerKey: boolean
}

type Service = 'omdb' | 'google-books'

/**
 * Settings of the online services (UC-18 step 2, NFR-20): the OMDb API key for DVDs and an optional Google Books
 * key. The keys stay on the server; this device only learns whether a key is saved and its last characters.
 */
export function OnlineDetailsCard() {
  const online = useOnlineStatus()
  const [keys, setKeys] = useState<KeysOverview | null>(null)
  const [loadError, setLoadError] = useState<unknown>(null)
  const location = useLocation()
  const card = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!online) return
    let cancelled = false
    api<KeysOverview>('/api/metadata/keys')
      .then((k) => !cancelled && (setKeys(k), setLoadError(null)))
      .catch((e) => !cancelled && setLoadError(e))
    return () => {
      cancelled = true
    }
  }, [online])

  // "Open settings" from a failed lookup leads here
  useEffect(() => {
    if (location.hash === '#online-details') card.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [location.hash])

  const update = (service: Service, status: KeyStatus) =>
    setKeys((k) => k && (service === 'omdb' ? { ...k, omdb: status } : { ...k, googleBooks: status }))

  return (
    <Card withBorder padding="lg" id="online-details" ref={card} data-testid="online-details-card">
      <Title order={4} mb="xs">
        Online details
      </Title>
      <Text size="sm" c="dimmed" mb="md">
        Book details come from Google Books, DVD details from OMDb (FR-21, FR-22).
      </Text>
      {!online ? (
        <Text size="sm" c="dimmed">
          The keys can be changed when this device is online.
        </Text>
      ) : loadError ? (
        <ErrorAlert error={loadError} />
      ) : !keys ? (
        <Loader size="sm" />
      ) : (
        <Stack gap="lg">
          <KeyField
            service="omdb"
            label="OMDb API key"
            status={keys.omdb}
            onChange={(s) => update('omdb', s)}
            help={
              <>
                Needed for DVDs. A free key (1,000 requests a day) is sent to you by e-mail:{' '}
                <Anchor href="https://www.omdbapi.com/apikey.aspx" target="_blank" rel="noopener noreferrer">
                  omdbapi.com/apikey.aspx
                </Anchor>
                . Click the activation link in that e-mail before you save the key here.
              </>
            }
          />
          <KeyField
            service="google-books"
            label="Google Books API key (optional)"
            status={keys.googleBooks}
            onChange={(s) => update('google-books', s)}
            help={
              <>
                Google Books also works without a key, but then shares a small daily limit with everyone else.
                {keys.googleBooksServerKey && ' The server already provides a key; a key saved here is used instead.'}{' '}
                If lookups fail because of that limit, create a free key in the{' '}
                <Anchor
                  href="https://console.cloud.google.com/apis/library/books.googleapis.com"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Google Cloud console
                </Anchor>
                .
              </>
            }
          />
        </Stack>
      )}
    </Card>
  )
}

function KeyField({
  service,
  label,
  status,
  help,
  onChange,
}: {
  service: Service
  label: string
  status: KeyStatus
  help: React.ReactNode
  onChange: (s: KeyStatus) => void
}) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const save = async (key: string | null) => {
    setBusy(true)
    setError(null)
    try {
      const r = await api<{ status: KeyStatus; checked: boolean }>(`/api/metadata/keys/${service}`, {
        method: key === null ? 'DELETE' : 'PUT',
        body: key === null ? undefined : { key },
      })
      onChange(r.status)
      setValue('')
      notifications.show({
        color: r.checked ? 'teal' : 'yellow',
        title: key === null ? 'Key removed' : 'Key saved',
        message:
          key === null
            ? `${label.replace(' (optional)', '')} removed.`
            : r.checked
              ? 'The service accepted the key.'
              : 'The service could not be asked, so the key has not been checked yet.',
      })
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  const fieldError = error instanceof ApiError && error.details.field === 'key' ? error.message : undefined
  return (
    <Stack gap={6} data-testid={`key-${service}`}>
      <Group gap="xs">
        <Text size="sm" fw={600}>
          {label}
        </Text>
        {status.saved ? (
          <Badge color="teal" variant="light">
            Saved · ends with {status.ending}
          </Badge>
        ) : (
          <Badge color="gray" variant="light">
            Not set
          </Badge>
        )}
      </Group>
      <Text size="xs" c="dimmed">
        {help}
      </Text>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (value.trim()) void save(value.trim())
        }}
      >
        <Group gap="xs" align="flex-start" wrap="nowrap">
          <TextInput
            aria-label={label}
            placeholder={status.saved ? 'Enter a new key to replace it' : 'Paste the key'}
            value={value}
            onChange={(e) => setValue(e.currentTarget.value)}
            error={fieldError}
            autoComplete="off"
            spellCheck={false}
            style={{ flex: 1 }}
          />
          <Button type="submit" loading={busy} disabled={!value.trim()}>
            Save
          </Button>
          {status.saved && (
            <Button variant="subtle" color="red" onClick={() => void save(null)} disabled={busy}>
              Remove
            </Button>
          )}
        </Group>
      </form>
      {error !== null && !fieldError && <ErrorAlert error={error} />}
      {fieldError && error instanceof ApiError && (
        <Text size="xs" c="red">
          {error.hint}
        </Text>
      )}
    </Stack>
  )
}
