import { useMemo, useState } from 'react'
import {
  Badge,
  Button,
  Card,
  Center,
  CloseButton,
  Group,
  Loader,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
  ThemeIcon,
  Title,
  UnstyledButton,
} from '@mantine/core'
import { IconBarcode, IconBook, IconChartBar, IconDisc, IconFilterOff, IconPlus, IconSearch } from '@tabler/icons-react'
import { Link, useSearchParams } from 'react-router'
import { useLists } from '../../lists/useLists'
import {
  genresOf,
  hasFilters,
  matchesFilters,
  matchesText,
  type Availability,
  type CatalogFilters,
} from '../../catalog/search'
import { CONDITIONS, creatorOf, KIND_LABEL, type Condition, type MediaItem, type MediaKind } from '../../catalog/types'
import { useCopiesByItem, useCopyCounts, useMediaItems, type CopyCounts } from '../../catalog/useCatalog'
import { Cover } from './OnlineLookup'
import { usePendingIds, useSyncStatus } from '../../sync/useSync'
import { percent, totalOf } from '../../progress/progressRules'
import { PROGRESS_STATUS_LABEL, type Progress, type ProgressStatus } from '../../progress/types'
import { useAllProgress } from '../../progress/useProgress'

const PAGE = 100

/**
 * Boundary object CatalogView (UC-6 Search Catalog): search (FR-18) and filters (FR-19) over the local copy.
 * The search text and the filters are kept in the address, so "back" returns to the same result.
 */
export function CatalogPage() {
  const items = useMediaItems()
  const counts = useCopyCounts()
  const copiesByItem = useCopiesByItem()
  const pending = usePendingIds()
  const { downloading } = useSyncStatus()
  const [params, setParams] = useSearchParams()
  const [shown, setShown] = useState(PAGE)

  const query = params.get('q') ?? ''
  const filters: CatalogFilters = {
    kind: (params.get('kind') as MediaKind | null) ?? 'ALL',
    genre: params.get('genre'),
    availability: (params.get('availability') as Availability | null) ?? 'any',
    condition: params.get('condition') as Condition | null,
    list: params.get('list'),
    progress: params.get('progress') as ProgressStatus | null,
  }
  const progressOf = useAllProgress()
  const lists = useLists()
  const listItems = useMemo(() => {
    const l = lists?.find((x) => x.id === filters.list)
    return l ? new Set(l.entries.map((e) => e.mediaItemId)) : new Set<string>()
  }, [lists, filters.list])
  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value === null || value === '' || value === 'ALL' || value === 'any') next.delete(key)
    else next.set(key, value)
    setParams(next, { replace: true })
    setShown(PAGE)
  }
  const clearAll = () => {
    setParams(new URLSearchParams(), { replace: true })
    setShown(PAGE)
  }

  const genres = useMemo(() => genresOf(items ?? []), [items])
  const result = useMemo(
    () =>
      (items ?? []).filter(
        (i) =>
          matchesText(i, query) &&
          matchesFilters(i, filters, counts?.get(i.id), copiesByItem?.get(i.id), listItems, progressOf?.get(i.id)?.status),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      items,
      counts,
      copiesByItem,
      query,
      filters.kind,
      filters.genre,
      filters.availability,
      filters.condition,
      listItems,
      filters.progress,
      progressOf,
    ],
  )
  const loading = !items || !counts || !copiesByItem || (downloading && items.length === 0)
  const searching = query.trim() !== '' || hasFilters(filters)

  return (
    <Stack gap="md">
      <Group justify="space-between">
        <div>
          <Title order={2} visibleFrom="sm">
            Catalog
          </Title>
          {items && (
            <Text c="dimmed" size="sm" data-testid="catalog-count">
              {searching ? `${result.length} of ${items.length} items` : `${items.length} item${items.length === 1 ? '' : 's'}`}
            </Text>
          )}
        </div>
        <Group gap="xs">
          <Button
            variant="subtle"
            component={Link}
            to="/reports/inventory"
            leftSection={<IconChartBar size={18} />}
            visibleFrom="sm"
          >
            Inventory
          </Button>
          <Button variant="light" component={Link} to="/scan" leftSection={<IconBarcode size={18} />} visibleFrom="sm">
            Scan ISBN
          </Button>
          <Button component={Link} to="/catalog/new" leftSection={<IconPlus size={18} />}>
            Add item
          </Button>
        </Group>
      </Group>

      {items && items.length > 0 && (
        <Stack gap="xs">
          <TextInput
            placeholder="Search title, author, ISBN, genre, tag…"
            leftSection={<IconSearch size={18} />}
            value={query}
            onChange={(e) => setParam('q', e.currentTarget.value)}
            rightSection={query ? <CloseButton aria-label="Clear search" onClick={() => setParam('q', null)} /> : null}
            aria-label="Search the catalog"
          />
          <Group gap="xs" wrap="wrap">
            <SegmentedControl
              size="xs"
              value={filters.kind}
              onChange={(v) => setParam('kind', v)}
              data={[
                { value: 'ALL', label: 'All' },
                { value: 'BOOK', label: 'Books' },
                { value: 'DVD', label: 'DVDs' },
              ]}
              aria-label="Media type"
            />
            <Select
              size="xs"
              w={150}
              placeholder="Genre"
              data={genres}
              value={filters.genre}
              onChange={(v) => setParam('genre', v)}
              clearable
              aria-label="Genre"
            />
            <Select
              size="xs"
              w={160}
              placeholder="Availability"
              data={[
                { value: 'available', label: 'Available now' },
                { value: 'none', label: 'None available' },
                { value: 'lost', label: 'With a lost copy' },
              ]}
              value={filters.availability === 'any' ? null : filters.availability}
              onChange={(v) => setParam('availability', v)}
              clearable
              aria-label="Availability"
            />
            <Select
              size="xs"
              w={150}
              placeholder="Condition"
              data={CONDITIONS}
              value={filters.condition}
              onChange={(v) => setParam('condition', v)}
              clearable
              aria-label="Condition"
            />
            {lists && lists.length > 0 && (
              <Select
                size="xs"
                w={170}
                placeholder="List"
                data={lists.map((l) => ({ value: l.id, label: l.name }))}
                value={filters.list ?? null}
                onChange={(v) => setParam('list', v)}
                clearable
                aria-label="List"
              />
            )}
            <Select
              size="xs"
              w={150}
              placeholder="Progress"
              data={(['IN_PROGRESS', 'COMPLETED', 'NOT_STARTED'] as const).map((v) => ({
                value: v,
                label: PROGRESS_STATUS_LABEL[v],
              }))}
              value={filters.progress ?? null}
              onChange={(v) => setParam('progress', v)}
              clearable
              aria-label="Progress"
            />
            {searching && (
              <Button size="xs" variant="subtle" leftSection={<IconFilterOff size={16} />} onClick={clearAll}>
                Clear
              </Button>
            )}
          </Group>
        </Stack>
      )}

      {loading ? (
        <Center py="xl">
          <Loader />
        </Center>
      ) : items.length === 0 ? (
        <Card withBorder padding="xl" data-testid="catalog-empty">
          <Stack align="center" gap="sm">
            <ThemeIcon size={56} radius="xl" variant="light">
              <IconBook size={30} />
            </ThemeIcon>
            <Text fw={600}>Your library is empty</Text>
            <Text c="dimmed" size="sm" ta="center">
              Add your first book or DVD. It works offline, too.
            </Text>
            <Button component={Link} to="/catalog/new" leftSection={<IconPlus size={18} />}>
              Add item
            </Button>
          </Stack>
        </Card>
      ) : result.length === 0 ? (
        // UC-6, 2a: no match
        <Card withBorder padding="xl" data-testid="catalog-no-match">
          <Stack align="center" gap="sm">
            <Text fw={600}>No items match</Text>
            <Text c="dimmed" size="sm" ta="center">
              Nothing in your catalog matches the search and the filters.
            </Text>
            <Button variant="light" leftSection={<IconFilterOff size={18} />} onClick={clearAll}>
              Clear search and filters
            </Button>
          </Stack>
        </Card>
      ) : (
        <Stack gap="sm" data-testid="catalog-list">
          {result.slice(0, shown).map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              counts={counts.get(item.id)}
              pending={pending.has(item.id)}
              progress={progressOf?.get(item.id)}
            />
          ))}
          {result.length > shown && (
            <Button variant="light" onClick={() => setShown((n) => n + PAGE)}>
              Show more ({result.length - shown} more)
            </Button>
          )}
        </Stack>
      )}
    </Stack>
  )
}

function ItemCard({
  item,
  counts,
  pending,
  progress,
}: {
  item: MediaItem
  counts?: CopyCounts
  pending: boolean
  progress?: Progress
}) {
  const total = counts?.total ?? 0
  const available = counts?.available ?? 0
  const lost = counts?.lost ?? 0
  // the low-stock threshold of the item (FR-47; the notification follows in step 9)
  const lowStock = counts !== undefined && item.lowStockThreshold > 0 && available < item.lowStockThreshold
  return (
    <UnstyledButton component={Link} to={`/catalog/${item.id}`} data-testid="catalog-item">
      <Card withBorder padding="sm">
        <Group wrap="nowrap" gap="md">
          {item.onlineMetadata?.coverImage ? (
            <Cover src={item.onlineMetadata.coverImage} size={34} />
          ) : (
            <ThemeIcon size={48} radius="md" variant="light" color="gray">
              {item.kind === 'BOOK' ? <IconBook size={26} /> : <IconDisc size={26} />}
            </ThemeIcon>
          )}
          <Stack gap={2} style={{ flex: 1, minWidth: 0 }}>
            <Text fw={600} truncate>
              {item.title}
            </Text>
            <Text size="sm" c="dimmed" truncate>
              {[creatorOf(item), `${total} cop${total === 1 ? 'y' : 'ies'}`].filter(Boolean).join(' · ')}
            </Text>
          </Stack>
          <Stack gap={4} align="flex-end">
            <Badge variant="light" color="gray" size="sm">
              {KIND_LABEL[item.kind]}
            </Badge>
            {total > 0 && (
              <Badge variant="light" color={available > 0 ? 'teal' : 'red'} size="sm" data-testid="availability">
                {available > 0 ? `${available} of ${total} available` : 'None available'}
              </Badge>
            )}
            <ProgressBadge item={item} progress={progress} />
            {lost > 0 && (
              <Badge variant="light" color="gray" size="sm">
                {lost} lost
              </Badge>
            )}
            {lowStock && (
              <Badge variant="light" color="orange" size="sm">
                Low stock
              </Badge>
            )}
            {pending && (
              <Badge variant="light" color="orange" size="sm">
                Not synchronised
              </Badge>
            )}
          </Stack>
        </Group>
      </Card>
    </UnstyledButton>
  )
}

/** Mock-up Figure 3.19 (a): item cards with their progress (FR-61). */
function ProgressBadge({ item, progress }: { item: MediaItem; progress?: Progress }) {
  if (!progress || progress.status === 'NOT_STARTED') return null
  if (progress.status === 'COMPLETED')
    return (
      <Badge variant="light" color="teal" size="sm" data-testid="progress-badge">
        Completed
      </Badge>
    )
  const total = totalOf(item)
  return (
    <Badge variant="light" color="blue" size="sm" data-testid="progress-badge">
      {total ? `${percent(progress.currentPosition, total)} % ${item.kind === 'BOOK' ? 'read' : 'watched'}` : 'In progress'}
    </Badge>
  )
}
