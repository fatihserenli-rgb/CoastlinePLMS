import { useEffect, useState } from 'react'
import { Badge, Card, Center, Checkbox, Group, Loader, SegmentedControl, Stack, Text, TextInput, Title, UnstyledButton } from '@mantine/core'
import { IconSearch } from '@tabler/icons-react'
import { Link, useSearchParams } from 'react-router'
import { KIND_LABEL } from '../../catalog/types'
import { ErrorAlert } from '../../components/ErrorAlert'
import { usePatronApi, type CatalogEntry } from './patronApi'

/** UC-6 Search Catalog for a patron (FR-8, FR-18): items with their availability, without data of other patrons. */
export function PatronCatalogPage() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const kind = params.get('kind') ?? 'ALL'
  const available = params.get('available') === '1'
  const [text, setText] = useState(q)

  // the server is asked a moment after the typing stops
  useEffect(() => {
    const t = setTimeout(() => {
      if (text === q) return
      const next = new URLSearchParams(params)
      if (text.trim()) next.set('q', text.trim())
      else next.delete('q')
      setParams(next, { replace: true })
    }, 300)
    return () => clearTimeout(t)
  }, [text, q, params, setParams])

  const query = new URLSearchParams()
  if (q) query.set('q', q)
  if (kind !== 'ALL') query.set('kind', kind)
  if (available) query.set('available', 'true')
  const { data, error } = usePatronApi<{ items: CatalogEntry[]; total: number }>(`/api/patron/catalog?${query}`)

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  return (
    <Stack gap="md">
      <Title order={2}>Catalog</Title>
      <TextInput
        placeholder="Search title, author, ISBN, genre…"
        leftSection={<IconSearch size={18} />}
        value={text}
        onChange={(e) => setText(e.currentTarget.value)}
        aria-label="Search the catalog"
      />
      <Group gap="md">
        <SegmentedControl
          size="xs"
          value={kind}
          onChange={(v) => setParam('kind', v === 'ALL' ? null : v)}
          data={[
            { value: 'ALL', label: 'All' },
            { value: 'BOOK', label: 'Books' },
            { value: 'DVD', label: 'DVDs' },
          ]}
          aria-label="Media type"
        />
        <Checkbox
          size="xs"
          label="Available now"
          checked={available}
          onChange={(e) => setParam('available', e.currentTarget.checked ? '1' : null)}
        />
      </Group>
      <ErrorAlert error={error} />
      {!data ? (
        !error && (
          <Center py="xl">
            <Loader />
          </Center>
        )
      ) : data.items.length === 0 ? (
        <Text c="dimmed" data-testid="patron-no-match">
          Nothing in the catalog matches.
        </Text>
      ) : (
        <Stack gap="sm">
          <Text size="sm" c="dimmed" data-testid="patron-catalog-count">
            {data.total > data.items.length ? `The first ${data.items.length} of ${data.total} items` : `${data.total} item${data.total === 1 ? '' : 's'}`}
          </Text>
          {data.items.map((i) => (
            <UnstyledButton key={i.id} component={Link} to={`/my/catalog/${i.id}`} data-testid="patron-item">
              <Card withBorder padding="sm">
                <Group justify="space-between" wrap="nowrap" gap="sm">
                  <div style={{ minWidth: 0 }}>
                    <Text fw={600} truncate>
                      {i.title}
                    </Text>
                    <Text size="sm" c="dimmed" truncate>
                      {[i.creator, i.year].filter(Boolean).join(' · ')}
                    </Text>
                  </div>
                  <Stack gap={4} align="flex-end">
                    <Badge variant="light" color="gray" size="sm">
                      {KIND_LABEL[i.kind]}
                    </Badge>
                    <Badge variant="light" color={i.available > 0 ? 'teal' : 'red'} size="sm">
                      {i.copies === 0 ? 'No copy' : i.available > 0 ? `${i.available} of ${i.copies} available` : 'None available'}
                    </Badge>
                  </Stack>
                </Group>
              </Card>
            </UnstyledButton>
          ))}
        </Stack>
      )}
    </Stack>
  )
}
