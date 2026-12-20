import { useState } from 'react'
import { Alert, Button, Card, Group, Stack, Text, TextInput, Title } from '@mantine/core'
import { IconBarcode, IconPlus, IconSearch } from '@tabler/icons-react'
import { Link } from 'react-router'
import { findByIsbn } from '../../catalog/duplicates'
import { normalizeIsbn } from '../../catalog/rules'
import { creatorOf } from '../../catalog/types'
import { useCopyCounts, useMediaItems } from '../../catalog/useCatalog'
import { CameraScanner } from '../../components/CameraScanner'

/**
 * Scan barcode (Figure 3.19b): an ISBN read with the camera, a USB barcode scanner or typed is looked up in the
 * catalog (FR-13). A known item offers a new copy (FR-14), an unknown ISBN starts "Add item".
 */
export function ScanPage() {
  const [code, setCode] = useState<string | null>(null)
  const [typed, setTyped] = useState('')

  const scanAnother = () => {
    setCode(null)
    setTyped('')
  }

  return (
    <Stack gap="lg" maw={640}>
      <Title order={2} visibleFrom="sm">
        Scan barcode
      </Title>
      <CameraScanner active={code === null} onIsbn={setCode} />
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (typed.trim()) setCode(typed.trim())
        }}
      >
        <Group align="flex-end" gap="xs" wrap="nowrap">
          <TextInput
            style={{ flex: 1 }}
            label="ISBN"
            description="Type it, or scan with a USB barcode scanner (it ends with Enter)"
            leftSection={<IconBarcode size={18} />}
            value={typed}
            onChange={(e) => setTyped(e.currentTarget.value)}
            autoFocus
          />
          <Button type="submit" leftSection={<IconSearch size={18} />}>
            Look up
          </Button>
        </Group>
      </form>
      {code !== null && <ScanResult code={code} onAgain={scanAnother} />}
    </Stack>
  )
}

function ScanResult({ code, onAgain }: { code: string; onAgain: () => void }) {
  const items = useMediaItems()
  const counts = useCopyCounts()
  const isbn = normalizeIsbn(code)
  if (!items || !counts) return null // wait until the catalog and the copy counts are loaded

  if (!isbn) {
    return (
      <Alert color="red" variant="light" data-testid="scan-result">
        <Text size="sm" fw={600}>
          “{code}” is not a valid ISBN.
        </Text>
        <Text size="sm">Check the number: ISBNs have 10 or 13 digits, book barcodes start with 978 or 979.</Text>
        <Button size="xs" variant="white" mt="xs" onClick={onAgain}>
          Try again
        </Button>
      </Alert>
    )
  }

  const item = findByIsbn(items, isbn)
  if (!item) {
    return (
      <Card withBorder padding="lg" data-testid="scan-result">
        <Text size="xs" c="dimmed">
          ISBN {isbn}
        </Text>
        <Text fw={600} mt={4}>
          Not in your catalog yet
        </Text>
        <Group mt="md">
          <Button component={Link} to={`/catalog/new?isbn=${isbn}`} leftSection={<IconPlus size={18} />}>
            Add as new book
          </Button>
          <Button variant="default" onClick={onAgain}>
            Scan another
          </Button>
        </Group>
      </Card>
    )
  }

  const n = counts.get(item.id)?.total ?? 0
  const details = [creatorOf(item), item.publisher, item.year, item.pageCount ? `${item.pageCount} pages` : null]
    .filter(Boolean)
    .join(' · ')
  return (
    <Card withBorder padding="lg" data-testid="scan-result">
      <Text size="xs" c="dimmed">
        ISBN {isbn} · found in your catalog
      </Text>
      <Text fw={700} size="lg" mt={4}>
        {item.title}
      </Text>
      {details && (
        <Text size="sm" c="dimmed">
          {details}
        </Text>
      )}
      <Text size="sm" c="orange.8" mt="xs">
        Possible duplicate: you already own {n} cop{n === 1 ? 'y' : 'ies'}.
      </Text>
      <Group mt="md">
        <Button component={Link} to={`/catalog/${item.id}?addCopy=1`}>
          Add copy
        </Button>
        <Button variant="default" component={Link} to={`/catalog/${item.id}`}>
          Open item
        </Button>
        <Button variant="subtle" onClick={onAgain}>
          Scan another
        </Button>
      </Group>
    </Card>
  )
}
