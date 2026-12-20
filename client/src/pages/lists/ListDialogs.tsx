import { useMemo, useState } from 'react'
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Group,
  Modal,
  ScrollArea,
  Stack,
  Text,
  TextInput,
  Textarea,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { IconSearch } from '@tabler/icons-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { fold } from '../../catalog/search'
import { creatorOf, KIND_LABEL, type MediaItem } from '../../catalog/types'
import { useToday } from '../../hooks/useToday'
import { cleanName, nameRefusal, suggestions } from '../../lists/listRules'
import type { CustomList } from '../../lists/types'
import { useLists } from '../../lists/useLists'
import { db } from '../../sync/db'
import { useSyncEngine } from '../../sync/useSync'

/**
 * FR-55, UC-14 step 1: a new list, or the name and description of an existing one. The name must not be used by
 * another list (1a); the check is shown while typing.
 *
 * @param onCreated called with the id of a new list (e.g. to add an item to it at once)
 */
export function ListFormDialog({
  opened,
  list,
  onClose,
  onCreated,
}: {
  opened: boolean
  list?: CustomList
  onClose: () => void
  onCreated?: (id: string) => void
}) {
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={list ? 'Edit list' : 'New list'}
      size="md"
      closeOnClickOutside={false}
    >
      {opened && <ListForm list={list} onDone={onClose} onCreated={onCreated} />}
    </Modal>
  )
}

function ListForm({
  list,
  onDone,
  onCreated,
}: {
  list?: CustomList
  onDone: () => void
  onCreated?: (id: string) => void
}) {
  const engine = useSyncEngine()
  const today = useToday()
  const lists = useLists()
  const [name, setName] = useState(list?.name ?? '')
  const [description, setDescription] = useState(list?.description ?? '')
  const [tried, setTried] = useState(false)
  const others = (lists ?? []).filter((l) => l.id !== list?.id).map((l) => l.name)
  const refusal = nameRefusal(name, others)
  // a used name is shown at once; an empty one only after "Save"
  const error = refusal && (tried || refusal.message.includes('already exists')) ? refusal.message : undefined

  const save = async () => {
    setTried(true)
    if (refusal) return
    if (list) {
      const changes: { name?: string; description?: string | null } = {}
      if (cleanName(name) !== list.name) changes.name = name
      if ((description.trim() || null) !== list.description) changes.description = description.trim() || null
      if (Object.keys(changes).length) await engine.enqueue('UpdateList', { id: list.id, changes })
    } else {
      const id = crypto.randomUUID()
      await engine.enqueue('CreateList', { id, name, description: description.trim() || null, createdOn: today })
      notifications.show({
        color: 'teal',
        title: 'List created',
        message: `“${cleanName(name)}” is ready for its items.`,
      })
      onCreated?.(id)
    }
    onDone()
  }

  return (
    <Stack gap="md">
      <TextInput
        label="Name"
        placeholder="e.g. Sci-Fi Weekend"
        value={name}
        onChange={(e) => setName(e.currentTarget.value)}
        error={error}
        maxLength={120}
        data-autofocus
        onKeyDown={(e) => e.key === 'Enter' && void save()}
      />
      <Textarea
        label="Description"
        placeholder="optional"
        value={description}
        onChange={(e) => setDescription(e.currentTarget.value)}
        autosize
        minRows={2}
        maxLength={500}
      />
      <Group justify="flex-end">
        <Button variant="default" onClick={onDone}>
          Cancel
        </Button>
        <Button onClick={() => void save()}>{list ? 'Save' : 'Create list'}</Button>
      </Group>
    </Stack>
  )
}

/** FR-56: choose items of the catalog that are not in the list yet. */
export function AddItemsDialog({ list, opened, onClose }: { list: CustomList; opened: boolean; onClose: () => void }) {
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={`Add items to “${list.name}”`}
      size="lg"
      closeOnClickOutside={false}
    >
      {opened && <AddItemsForm list={list} onDone={onClose} />}
    </Modal>
  )
}

function AddItemsForm({ list, onDone }: { list: CustomList; onDone: () => void }) {
  const engine = useSyncEngine()
  const items = useLiveQuery(() => db.items.toArray(), [])
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<string[]>([])
  const inList = useMemo(() => new Set(list.entries.map((e) => e.mediaItemId)), [list.entries])
  const candidates = useMemo(() => {
    const q = fold(query.trim())
    return (items ?? [])
      .filter((i) => !inList.has(i.id))
      .filter((i) => !q || fold(`${i.title} ${creatorOf(i)} ${i.isbn ?? ''}`).includes(q))
      .sort((a, b) => a.title.localeCompare(b.title, 'tr'))
  }, [items, inList, query])

  const add = async () => {
    if (!chosen.length) return
    await engine.enqueue('AddToList', { id: list.id, mediaItemIds: chosen })
    notifications.show({
      color: 'teal',
      title: 'Added',
      message: `${chosen.length} item${chosen.length === 1 ? '' : 's'} added to “${list.name}”.`,
    })
    onDone()
  }

  return (
    <Stack gap="sm">
      <TextInput
        placeholder="Search title, author or ISBN"
        leftSection={<IconSearch size={16} />}
        value={query}
        onChange={(e) => setQuery(e.currentTarget.value)}
        aria-label="Search items"
        data-autofocus
      />
      <ScrollArea.Autosize mah={360}>
        <Checkbox.Group value={chosen} onChange={setChosen}>
          <Stack gap={6}>
            {candidates.length === 0 && (
              <Text size="sm" c="dimmed">
                {items?.length ? 'No other item matches.' : 'The catalog is empty.'}
              </Text>
            )}
            {candidates.slice(0, 200).map((i) => (
              <Checkbox key={i.id} value={i.id} label={<ItemLabel item={i} />} />
            ))}
          </Stack>
        </Checkbox.Group>
      </ScrollArea.Autosize>
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          {chosen.length} chosen
        </Text>
        <Group gap="xs">
          <Button variant="default" onClick={onDone}>
            Cancel
          </Button>
          <Button onClick={() => void add()} disabled={!chosen.length}>
            Add {chosen.length || ''} item{chosen.length === 1 ? '' : 's'}
          </Button>
        </Group>
      </Group>
    </Stack>
  )
}

/**
 * FR-73, UC-14 2a: up to 10 items of the catalog that share a genre, a creator or a tag with the list; the ones the
 * librarian accepts (all are ticked at first) are added.
 */
export function SuggestionsDialog({
  list,
  opened,
  onClose,
}: {
  list: CustomList
  opened: boolean
  onClose: () => void
}) {
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={`Suggestions for “${list.name}”`}
      size="lg"
      closeOnClickOutside={false}
    >
      {opened && <SuggestionsForm list={list} onDone={onClose} />}
    </Modal>
  )
}

function SuggestionsForm({ list, onDone }: { list: CustomList; onDone: () => void }) {
  const engine = useSyncEngine()
  const proposed = useLiveQuery(async () => suggestions(list, await db.items.toArray()), [list])
  const [rejected, setRejected] = useState<string[]>([])
  if (!proposed) return null
  const accepted = proposed.filter((s) => !rejected.includes(s.item.id)).map((s) => s.item.id)

  const add = async () => {
    if (!accepted.length) return
    await engine.enqueue('AddToList', { id: list.id, mediaItemIds: accepted })
    notifications.show({
      color: 'teal',
      title: 'Suggestions added',
      message: `${accepted.length} item${accepted.length === 1 ? '' : 's'} added to “${list.name}”.`,
    })
    onDone()
  }

  if (proposed.length === 0)
    return (
      <Stack gap="md">
        <Alert color="gray" variant="light" data-testid="no-suggestions">
          {list.entries.length === 0
            ? 'Add some items first: the suggestions are items with the same genre, creator or tag.'
            : 'No other item of the catalog shares a genre, a creator or a tag with this list.'}
        </Alert>
        <Group justify="flex-end">
          <Button variant="default" onClick={onDone}>
            Close
          </Button>
        </Group>
      </Stack>
    )

  return (
    <Stack gap="sm">
      <Text size="sm" c="dimmed">
        Items of your catalog that share a genre, a creator or a tag with this list. Untick the ones you do not want.
      </Text>
      <Stack gap={8} data-testid="suggestions">
        {proposed.map((s) => (
          <div key={s.item.id} data-testid="suggestion">
            <Checkbox
              checked={!rejected.includes(s.item.id)}
              onChange={(e) => {
                // read now: the event is gone when React runs the update
                const accept = e.currentTarget.checked
                setRejected((r) => (accept ? r.filter((x) => x !== s.item.id) : [...r, s.item.id]))
              }}
              label={
                <Stack gap={2}>
                  <ItemLabel item={s.item} />
                  <Group gap={4}>
                    {s.reasons.map((r) => (
                      <Badge key={r} size="xs" variant="light" color="gray">
                        {r}
                      </Badge>
                    ))}
                  </Group>
                </Stack>
              }
            />
          </div>
        ))}
      </Stack>
      <Group justify="flex-end">
        <Button variant="default" onClick={onDone}>
          Cancel
        </Button>
        <Button onClick={() => void add()} disabled={!accepted.length}>
          Add {accepted.length} item{accepted.length === 1 ? '' : 's'}
        </Button>
      </Group>
    </Stack>
  )
}

function ItemLabel({ item }: { item: MediaItem }) {
  return (
    <Text size="sm">
      {item.title}
      <Text span size="xs" c="dimmed">
        {' '}
        · {KIND_LABEL[item.kind]}
        {creatorOf(item) ? ` · ${creatorOf(item)}` : ''}
      </Text>
    </Text>
  )
}
