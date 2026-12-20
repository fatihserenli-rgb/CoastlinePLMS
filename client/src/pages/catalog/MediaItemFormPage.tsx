import { useEffect, useRef, useState } from 'react'
import {
  Alert,
  Button,
  Card,
  Center,
  Divider,
  Group,
  Loader,
  NumberInput,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  TagsInput,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core'
import { IconAlertTriangle, IconBook, IconCopy, IconDisc } from '@tabler/icons-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { findByIsbn, possibleDuplicates } from '../../catalog/duplicates'
import { cleanItem, localToday, normalizeIsbn, validateCopy, validateItem, type FieldErrors } from '../../catalog/rules'
import { DISC_FORMATS, emptyItemData, type CopyData, type MediaItem, type MediaItemData, type MediaKind } from '../../catalog/types'
import { useCopyCounts, useMediaItem, useMediaItems } from '../../catalog/useCatalog'
import { useSyncEngine } from '../../sync/useSync'
import { queryFor } from '../../catalog/metadata'
import { CopyFields } from './CopyFields'
import { OnlineDetails } from './OnlineDetails'
import { OnlineLookupBar, OnlineLookupDialogs } from './OnlineLookup'
import { useOnlineLookup } from './useOnlineLookup'

/** Boundary object MediaItemForm: add a book or DVD with its first copy (UC-3) or change it (UC-5, FR-15). */
export function MediaItemFormPage() {
  const { id } = useParams()
  const existing = useMediaItem(id)
  if (id && existing === undefined) {
    return (
      <Center py="xl">
        <Loader />
      </Center>
    )
  }
  if (id && existing === null) {
    return <Alert color="red">This item is not in the catalog.</Alert>
  }
  return <ItemForm key={id ?? 'new'} existing={existing ?? undefined} />
}

const ITEM_KEYS: (keyof MediaItemData)[] = [
  'title',
  'genre',
  'language',
  'year',
  'tags',
  'notes',
  'lowStockThreshold',
  'isbn',
  'authors',
  'publisher',
  'pageCount',
  'director',
  'studio',
  'runtimeMinutes',
  'discFormat',
  'onlineMetadata',
]

function ItemForm({ existing }: { existing?: MediaItem }) {
  const engine = useSyncEngine()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  // ?isbn=… when coming from the scanner (FR-13)
  const [data, setData] = useState<MediaItemData>(() =>
    existing ? { ...existing } : { ...emptyItemData('BOOK'), isbn: params.get('isbn') },
  )
  const items = useMediaItems()
  const counts = useCopyCounts()
  // An ISBN that is already in the catalog fills the empty description fields from that item, so that the
  // librarian sees at once which book it is (the duplicate warning below still offers to add a copy instead).
  const isbn = !existing && data.kind === 'BOOK' ? normalizeIsbn(data.isbn) : null
  const [checkedIsbn, setCheckedIsbn] = useState<string | null>(null)
  const [copiedFrom, setCopiedFrom] = useState<MediaItem | null>(null)
  if (items && isbn !== checkedIsbn) {
    setCheckedIsbn(isbn)
    const match = isbn ? findByIsbn(items, isbn) : undefined
    if (match && !data.title.trim() && data.authors.length === 0) {
      setData((d) => ({ ...d, ...descriptionOf(match) }))
      setCopiedFrom(match)
    }
  }
  // FR-14: the same ISBN, or the same title and creator, may be the same item
  const duplicates = possibleDuplicates(items ?? [], data, existing?.id)
  const [duplicateConfirmed, setDuplicateConfirmed] = useState(false)
  const [askDuplicate, setAskDuplicate] = useState(false)
  const [copy, setCopy] = useState<CopyData>({ shelfLocation: null, condition: 'GOOD', acquisitionDate: localToday() })
  // Errors are shown after the first attempt to save and then follow the entries: a corrected field loses its
  // error at once, a field that is still wrong keeps it.
  const [triedToSave, setTriedToSave] = useState(false)
  const [saving, setSaving] = useState(false)
  const errors: FieldErrors = triedToSave ? { ...validateItem(data), ...(existing ? {} : validateCopy(copy)) } : {}

  const set = <K extends keyof MediaItemData>(key: K, value: MediaItemData[K]) => setData((d) => ({ ...d, [key]: value }))
  const text = (key: keyof MediaItemData, label: string, extra: object = {}) => (
    <TextInput
      label={label}
      value={(data[key] as string | null) ?? ''}
      // an emptied field becomes null – except the title, which is always text (an empty one is "missing")
      onChange={(e) => set(key, (e.currentTarget.value || (key === 'title' ? '' : null)) as never)}
      error={errors[key]}
      {...extra}
    />
  )
  const number = (key: keyof MediaItemData, label: string, extra: object = {}) => (
    <NumberInput
      label={label}
      value={(data[key] as number | null) ?? ''}
      onChange={(v) => set(key, (v === '' ? null : Number(v)) as never)}
      error={errors[key]}
      allowDecimal={false}
      {...extra}
    />
  )

  const save = async (confirmed = duplicateConfirmed) => {
    setTriedToSave(true)
    const problems = { ...validateItem(data), ...(existing ? {} : validateCopy(copy)) }
    if (Object.keys(problems).length > 0) return
    if (!existing && duplicates.length > 0 && !confirmed) {
      setAskDuplicate(true) // FR-14: the librarian decides
      return
    }
    setSaving(true)
    const clean = cleanItem(data)
    if (existing) {
      // only the changed fields are sent (FR-15)
      const changes: Partial<MediaItemData> = {}
      for (const key of ITEM_KEYS) {
        if (JSON.stringify(clean[key]) !== JSON.stringify(existing[key])) Object.assign(changes, { [key]: clean[key] })
      }
      if (Object.keys(changes).length > 0) await engine.enqueue('UpdateMediaItem', { id: existing.id, changes })
      navigate(`/catalog/${existing.id}`)
    } else {
      const id = crypto.randomUUID()
      await engine.enqueue('AddMediaItem', { id, item: clean, firstCopy: { id: crypto.randomUUID(), ...copy } })
      navigate(`/catalog/${id}`, { replace: true })
    }
  }

  // UC-4 (FR-21 – FR-25): online details. A scanned ISBN that is not in the catalog is looked up at once
  // (scenario addDuneWithOnlineMetadata), and so is an item opened with "Refresh info" (?lookup=1).
  const online = useOnlineLookup()
  const autoStarted = useRef(false)
  useEffect(() => {
    if (autoStarted.current || !items || !navigator.onLine) return
    autoStarted.current = true
    const scanned = !existing && params.get('isbn') && isbn && !findByIsbn(items, isbn)
    const query = queryFor(data)
    if ((scanned || params.get('lookup') === '1') && query) void online.start(query)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items])
  /** Enter in the ISBN field (a USB scanner ends with Enter): look the book up instead of saving the form. */
  const isbnEntered = () => {
    const query = queryFor(data)
    if (!navigator.onLine || !query || !('isbn' in query)) return
    if (!existing && items && findByIsbn(items, query.isbn)) return // the duplicate warning says what to do
    void online.start(query)
  }

  const kind = data.kind
  return (
    <Stack gap="lg" maw={860}>
      <Title order={2}>{existing ? `Edit “${existing.title}”` : 'Add item'}</Title>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
        noValidate
      >
        <Stack gap="lg">
          {!existing && (
            <SegmentedControl
              value={kind}
              onChange={(v) => setData((d) => ({ ...emptyItemData(v as MediaKind), title: d.title, tags: d.tags }))}
              data={[
                { value: 'BOOK', label: <Label icon={<IconBook size={16} />} text="Book" /> },
                { value: 'DVD', label: <Label icon={<IconDisc size={16} />} text="DVD" /> },
              ]}
              aria-label="Kind of item"
            />
          )}

          <Card withBorder padding="lg">
            <Stack gap="md">
              <OnlineLookupBar lookup={online} data={data} />
              {text('title', 'Title', { required: true })}
              {kind === 'BOOK' ? (
                <>
                  <TagsInput
                    label="Authors"
                    description="Press Enter after each name"
                    required
                    value={data.authors}
                    onChange={(v) => set('authors', v)}
                    error={errors.authors}
                    acceptValueOnBlur
                  />
                  <SimpleGrid cols={{ base: 1, sm: 2 }}>
                    {text('isbn', 'ISBN', {
                      placeholder: '978-…',
                      description: 'Type it or use a USB barcode scanner',
                      // a USB scanner ends with Enter: that must not save the form, it looks the book up
                      onKeyDown: (e: React.KeyboardEvent) => {
                        if (e.key !== 'Enter') return
                        e.preventDefault()
                        isbnEntered()
                      },
                    })}
                    {text('publisher', 'Publisher')}
                    {number('year', 'Publication year')}
                    {number('pageCount', 'Page count', { min: 1 })}
                  </SimpleGrid>
                </>
              ) : (
                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                  {text('director', 'Director')}
                  {text('studio', 'Studio')}
                  {number('year', 'Release year')}
                  {number('runtimeMinutes', 'Runtime (minutes)', { min: 1 })}
                  <Select
                    label="Disc format"
                    data={DISC_FORMATS}
                    value={data.discFormat}
                    onChange={(v) => set('discFormat', v)}
                    clearable
                    error={errors.discFormat}
                  />
                </SimpleGrid>
              )}
              <SimpleGrid cols={{ base: 1, sm: 2 }}>
                {text('genre', 'Genre')}
                {text('language', 'Language')}
              </SimpleGrid>
              <TagsInput
                label="Tags"
                description="Press Enter after each tag"
                value={data.tags}
                onChange={(v) => set('tags', v)}
                acceptValueOnBlur
              />
              <Textarea
                label="Notes"
                autosize
                minRows={2}
                value={data.notes ?? ''}
                onChange={(e) => set('notes', e.currentTarget.value || null)}
              />
              {number('lowStockThreshold', 'Low-stock threshold', {
                description: 'Notify when fewer copies than this are available (0 = never)',
                min: 0,
                maw: 260,
              })}
            </Stack>
          </Card>

          {data.onlineMetadata && (
            <Card withBorder padding="lg" data-testid="accepted-online-details">
              <Group justify="space-between" mb="sm">
                <Text fw={600}>Online details</Text>
                <Button size="compact-sm" variant="subtle" color="red" onClick={() => set('onlineMetadata', null)}>
                  Remove
                </Button>
              </Group>
              <OnlineDetails metadata={data.onlineMetadata} title={data.title} />
            </Card>
          )}
          <OnlineLookupDialogs lookup={online} data={data} onApply={setData} />

          {!existing && (
            <Card withBorder padding="lg">
              <Text fw={600} mb="sm">
                First copy
              </Text>
              <CopyFields value={copy} onChange={setCopy} errors={errors} />
            </Card>
          )}

          {copiedFrom && (
            <Alert color="blue" variant="light" icon={<IconCopy size={18} />} data-testid="copied-from-catalog">
              The details were copied from “{copiedFrom.title}”, which has the same ISBN. Check them before saving.
            </Alert>
          )}

          {duplicates.length > 0 && !duplicateConfirmed && (
            <Alert
              color="yellow"
              variant={askDuplicate ? 'filled' : 'light'}
              icon={<IconAlertTriangle size={18} />}
              title="Possible duplicate"
              data-testid="duplicate-warning"
            >
              <Stack gap="xs">
                {duplicates.map((d) => {
                  const n = counts?.get(d.id)?.total
                  const facts = [
                    n === undefined ? null : `${n} cop${n === 1 ? 'y' : 'ies'}`,
                    d.isbn && d.isbn === cleanItem(data).isbn ? 'same ISBN' : null,
                  ].filter(Boolean)
                  return (
                    <Group key={d.id} justify="space-between" gap="xs">
                      <Text size="sm">
                        “{d.title}” is already in your catalog{facts.length ? ` (${facts.join(', ')})` : ''}.
                      </Text>
                      {!existing && (
                        <Button size="xs" variant="white" component={Link} to={`/catalog/${d.id}?addCopy=1`}>
                          Add a copy to it instead
                        </Button>
                      )}
                    </Group>
                  )
                })}
                {!existing && askDuplicate && (
                  <Group>
                    <Button
                      size="xs"
                      variant="white"
                      color="dark"
                      onClick={() => {
                        setDuplicateConfirmed(true)
                        void save(true)
                      }}
                    >
                      Save as a new item anyway
                    </Button>
                  </Group>
                )}
              </Stack>
            </Alert>
          )}

          {Object.keys(errors).length > 0 && (
            <Alert color="red" variant="light" role="alert">
              Some entries are missing or not valid. Correct the marked fields and save again.
            </Alert>
          )}
          <Divider />
          <Group justify="flex-end">
            <Button variant="default" component={Link} to={existing ? `/catalog/${existing.id}` : '/catalog'}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save
            </Button>
          </Group>
        </Stack>
      </form>
    </Stack>
  )
}

/** The description of a book in the catalog, without its notes and settings. */
function descriptionOf(item: MediaItem): Partial<MediaItemData> {
  return {
    title: item.title,
    authors: item.authors,
    publisher: item.publisher,
    year: item.year,
    pageCount: item.pageCount,
    genre: item.genre,
    language: item.language,
    tags: item.tags,
  }
}

function Label({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <Group gap={6} justify="center" wrap="nowrap">
      {icon}
      <span>{text}</span>
    </Group>
  )
}
