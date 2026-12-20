import { useState } from 'react'
import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Center,
  Group,
  Loader,
  Menu,
  Rating,
  Select,
  Stack,
  Text,
  Title,
} from '@mantine/core'
import { modals } from '@mantine/modals'
import {
  IconArrowDown,
  IconArrowUp,
  IconBook,
  IconBulb,
  IconDisc,
  IconDots,
  IconEdit,
  IconFilter,
  IconPlus,
  IconTrash,
  IconX,
} from '@tabler/icons-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useNavigate, useParams } from 'react-router'
import { creatorOf } from '../../catalog/types'
import { formatDate } from '../../lib/format'
import { sortRows, type ListRow } from '../../lists/listRules'
import { LIST_SORT_LABEL, type ListSort } from '../../lists/types'
import { useList } from '../../lists/useLists'
import { db } from '../../sync/db'
import { useSyncEngine } from '../../sync/useSync'
import { AddItemsDialog, ListFormDialog, SuggestionsDialog } from './ListDialogs'

/**
 * One custom list (UC-14): its items in the chosen order (FR-58) – moved up and down in "My order" –, adding items and
 * suggestions (FR-56, FR-73), removing items and deleting the list (FR-57).
 */
export function ListPage() {
  const { id } = useParams()
  const list = useList(id)
  const items = useLiveQuery(() => db.items.toArray(), [])
  const engine = useSyncEngine()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [suggesting, setSuggesting] = useState(false)

  if (list === undefined || items === undefined) {
    return (
      <Center py="xl">
        <Loader />
      </Center>
    )
  }
  if (list === null) {
    return (
      <Alert color="gray" title="List not found">
        The list may have been deleted.{' '}
        <Anchor component={Link} to="/lists">
          Back to the lists
        </Anchor>
      </Alert>
    )
  }

  const byId = new Map(items.map((i) => [i.id, i]))
  const rows: ListRow[] = list.entries.flatMap((entry) => {
    const item = byId.get(entry.mediaItemId)
    return item ? [{ entry, item }] : []
  })
  const shown = sortRows(rows, list.sortOrder)
  const manual = list.sortOrder === 'MANUAL'

  const move = (index: number, by: -1 | 1) => {
    const order = rows.map((r) => r.item.id)
    const [moved] = order.splice(index, 1)
    order.splice(index + by, 0, moved)
    void engine.enqueue('ReorderList', { id: list.id, mediaItemIds: order })
  }
  const remove = (row: ListRow) => void engine.enqueue('RemoveFromList', { id: list.id, mediaItemId: row.item.id })
  const deleteList = () =>
    modals.openConfirmModal({
      title: `Delete the list “${list.name}”?`,
      children: <Text size="sm">Only the list is deleted; its {rows.length} items stay in the catalog.</Text>,
      labels: { confirm: 'Delete list', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: async () => {
        await engine.enqueue('DeleteList', { id: list.id })
        navigate('/lists', { replace: true })
      },
    })

  return (
    <Stack gap="md">
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <div style={{ minWidth: 0 }}>
          <Anchor component={Link} to="/lists" size="sm">
            Lists
          </Anchor>
          <Title order={2} data-testid="list-name">
            {list.name}
          </Title>
          {list.description && <Text c="dimmed">{list.description}</Text>}
          <Text size="xs" c="dimmed" mt={4} data-testid="list-summary">
            {rows.length} item{rows.length === 1 ? '' : 's'} · created {formatDate(`${list.createdOn}T12:00:00`)}
          </Text>
        </div>
        <Menu position="bottom-end" withinPortal>
          <Menu.Target>
            <ActionIcon variant="subtle" color="gray" size="lg" aria-label="List actions">
              <IconDots size={20} />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item leftSection={<IconEdit size={16} />} onClick={() => setEditing(true)}>
              Edit name and description
            </Menu.Item>
            <Menu.Item leftSection={<IconFilter size={16} />} component={Link} to={`/catalog?list=${list.id}`}>
              Show in the catalog
            </Menu.Item>
            <Menu.Item color="red" leftSection={<IconTrash size={16} />} onClick={deleteList}>
              Delete list
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Group>

      <Group justify="space-between" wrap="wrap" gap="xs">
        <Select
          label="Sort by"
          size="xs"
          w={170}
          data={(Object.keys(LIST_SORT_LABEL) as ListSort[]).map((s) => ({ value: s, label: LIST_SORT_LABEL[s] }))}
          value={list.sortOrder}
          onChange={(v) =>
            v && void engine.enqueue('UpdateList', { id: list.id, changes: { sortOrder: v as ListSort } })
          }
          allowDeselect={false}
          comboboxProps={{ withinPortal: true }}
        />
        <Group gap="xs">
          <Button variant="light" size="xs" leftSection={<IconBulb size={16} />} onClick={() => setSuggesting(true)}>
            Suggestions
          </Button>
          <Button size="xs" leftSection={<IconPlus size={16} />} onClick={() => setAdding(true)}>
            Add items
          </Button>
        </Group>
      </Group>

      {rows.length === 0 ? (
        <Card withBorder padding="xl" data-testid="empty-list">
          <Text size="sm" c="dimmed" ta="center">
            This list is empty. Use “Add items”, or “Add to list” on the page of an item.
          </Text>
        </Card>
      ) : (
        <Stack gap="xs">
          {shown.map((row, i) => (
            <Card key={row.item.id} withBorder padding="sm" data-testid="list-row">
              <Group justify="space-between" wrap="nowrap" gap="xs">
                <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
                  {row.item.kind === 'BOOK' ? <IconBook size={20} /> : <IconDisc size={20} />}
                  <div style={{ minWidth: 0 }}>
                    <Anchor
                      component={Link}
                      to={`/catalog/${row.item.id}`}
                      fw={600}
                      size="sm"
                      c="inherit"
                      truncate="end"
                    >
                      {row.item.title}
                    </Anchor>
                    <Group gap="xs">
                      <Text size="xs" c="dimmed">
                        {creatorOf(row.item) || '–'}
                      </Text>
                      {row.item.personalRating ? (
                        <Rating value={row.item.personalRating} readOnly size="xs" aria-label="My rating" />
                      ) : (
                        <Badge size="xs" variant="light" color="gray">
                          not rated
                        </Badge>
                      )}
                    </Group>
                  </div>
                </Group>
                <Group gap={2} wrap="nowrap">
                  {manual && (
                    <>
                      <ActionIcon
                        variant="subtle"
                        color="gray"
                        disabled={i === 0}
                        onClick={() => move(i, -1)}
                        aria-label={`Move ${row.item.title} up`}
                      >
                        <IconArrowUp size={16} />
                      </ActionIcon>
                      <ActionIcon
                        variant="subtle"
                        color="gray"
                        disabled={i === shown.length - 1}
                        onClick={() => move(i, 1)}
                        aria-label={`Move ${row.item.title} down`}
                      >
                        <IconArrowDown size={16} />
                      </ActionIcon>
                    </>
                  )}
                  <ActionIcon
                    variant="subtle"
                    color="red"
                    onClick={() => remove(row)}
                    aria-label={`Remove ${row.item.title} from the list`}
                  >
                    <IconX size={16} />
                  </ActionIcon>
                </Group>
              </Group>
            </Card>
          ))}
          {!manual && (
            <Text size="xs" c="dimmed">
              Choose “My order” to move items up and down.
            </Text>
          )}
        </Stack>
      )}

      <ListFormDialog opened={editing} list={list} onClose={() => setEditing(false)} />
      <AddItemsDialog list={list} opened={adding} onClose={() => setAdding(false)} />
      <SuggestionsDialog list={list} opened={suggesting} onClose={() => setSuggesting(false)} />
    </Stack>
  )
}
