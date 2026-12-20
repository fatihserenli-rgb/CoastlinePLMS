import { useState } from 'react'
import {
  Alert,
  Anchor,
  Button,
  Checkbox,
  Group,
  Image,
  Loader,
  Modal,
  SegmentedControl,
  Stack,
  Text,
  UnstyledButton,
} from '@mantine/core'
import { IconAlertCircle, IconWorldSearch } from '@tabler/icons-react'
import { useMediaQuery } from '@mantine/hooks'
import { Link } from 'react-router'
import {
  applyReview,
  defaultChoices,
  describeQuery,
  queryFor,
  reviewRows,
  sourceOf,
  type Choice,
  type MetadataResult,
  type ReviewField,
} from '../../catalog/metadata'
import { SOURCE_LABEL, type MediaItemData } from '../../catalog/types'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { ApiError } from '../../lib/http'
import classes from './OnlineLookup.module.css'
import type { OnlineLookup } from './useOnlineLookup'

/** The "Find online details" bar of the item form with the state of the search. */
export function OnlineLookupBar({ lookup: l, data }: { lookup: OnlineLookup; data: MediaItemData }) {
  const online = useOnlineStatus()
  const query = queryFor(data)
  const service = data.kind === 'BOOK' ? 'Google Books' : 'OMDb'
  const what = data.kind === 'BOOK' ? 'an ISBN, a title or an author' : 'the title'
  const { state } = l
  return (
    <Stack gap="xs" data-testid="online-lookup">
      <Group gap="sm" wrap="wrap">
        <Button
          variant="light"
          leftSection={<IconWorldSearch size={18} />}
          onClick={() => query && void l.start(query)}
          disabled={!online || !query}
          loading={state.kind === 'loading'}
        >
          Find online details
        </Button>
        <Text size="sm" c="dimmed" style={{ flex: 1, minWidth: 200 }}>
          {!online
            ? 'Online details need an internet connection. You can enter everything yourself and add them later with “Refresh info”.'
            : query
              ? `Searches ${service} for ${describeQuery(query)}.`
              : data.kind === 'BOOK'
                ? `Enter ${what} first; ${service} is searched with it.`
                : 'Enter the title first; OMDb can only search by title, not by director.'}
        </Text>
      </Group>
      {state.kind === 'loading' && (
        <Group gap="xs" data-testid="lookup-waiting">
          <Loader size="xs" />
          <Text size="sm">
            Asking {SOURCE_LABEL[sourceOf(state.query)]} for {describeQuery(state.query)}… (at most 5 seconds)
          </Text>
          <Button size="compact-xs" variant="subtle" onClick={l.reset}>
            Cancel
          </Button>
        </Group>
      )}
      {state.kind === 'error' && <LookupError error={state.error} onClose={l.reset} />}
      {state.kind === 'none' && (
        <Alert color="yellow" variant="light" withCloseButton onClose={l.reset} data-testid="lookup-none">
          {SOURCE_LABEL[sourceOf(state.query)]} has nothing for {describeQuery(state.query)}. Check the entry, search by
          title instead, or enter the details yourself.
        </Alert>
      )}
    </Stack>
  )
}

function LookupError({ error, onClose }: { error: unknown; onClose: () => void }) {
  const message = error instanceof Error ? error.message : 'The online details could not be retrieved.'
  const hint = error instanceof ApiError ? error.hint : ''
  const settings = error instanceof ApiError && error.code.startsWith('METADATA_KEY')
  const keyHint = error instanceof ApiError && /API key/.test(error.hint)
  return (
    <Alert
      color="orange"
      variant="light"
      icon={<IconAlertCircle size={18} />}
      withCloseButton
      onClose={onClose}
      role="alert"
      data-testid="lookup-error"
    >
      <Text fw={600} size="sm">
        {message}
      </Text>
      {hint && (
        <Text size="sm" mt={4}>
          {hint}
        </Text>
      )}
      {(settings || keyHint) && (
        <Button component={Link} to="/settings#online-details" size="compact-sm" variant="white" mt="xs">
          Open settings
        </Button>
      )}
    </Alert>
  )
}

/** Choosing among several results, and the review of one result (FR-23, FR-24). */
export function OnlineLookupDialogs({
  lookup: l,
  data,
  onApply,
}: {
  lookup: OnlineLookup
  data: MediaItemData
  onApply: (next: MediaItemData) => void
}) {
  const { state } = l
  return (
    <>
      <Modal
        opened={state.kind === 'choose'}
        onClose={l.reset}
        title={state.kind === 'choose' ? `${SOURCE_LABEL[sourceOf(state.query)]}: ${state.results.length} results` : ''}
        size="lg"
      >
        {state.kind === 'choose' && (
          <Stack gap="xs" data-testid="lookup-results">
            <Text size="sm" c="dimmed">
              Choose the right one for {describeQuery(state.query)}.
            </Text>
            {state.results.map((r, i) => (
              <UnstyledButton
                key={i}
                className={classes.result}
                onClick={() => l.setState({ ...state, kind: 'review', result: r })}
              >
                <Group wrap="nowrap" gap="sm">
                  <Cover src={r.coverImage} size={48} />
                  <div>
                    <Text fw={600}>{r.title}</Text>
                    <Text size="sm" c="dimmed">
                      {[r.authors.join(', ') || r.director, r.year, r.publisher].filter(Boolean).join(' · ')}
                    </Text>
                  </div>
                </Group>
              </UnstyledButton>
            ))}
          </Stack>
        )}
      </Modal>
      {state.kind === 'review' && (
        <ReviewDialog
          key={`${state.result.title}-${state.result.sourceLink}`}
          data={data}
          result={state.result}
          onBack={state.results.length > 1 ? () => l.setState({ ...state, kind: 'choose' }) : undefined}
          onCancel={l.reset}
          onApply={(next) => {
            onApply(next)
            l.reset()
          }}
        />
      )}
    </>
  )
}

function ReviewDialog({
  data,
  result,
  onBack,
  onCancel,
  onApply,
}: {
  data: MediaItemData
  result: MetadataResult
  onBack?: () => void
  onCancel: () => void
  onApply: (next: MediaItemData) => void
}) {
  const rows = reviewRows(data, result)
  const [choices, setChoices] = useState(() => defaultChoices(rows))
  const choose = (field: ReviewField, c: Choice) => setChoices((x) => ({ ...x, [field]: c }))
  const decidable = rows.filter((r) => r.state !== 'same')
  const accepted = decidable.filter((r) => choices[r.field] === 'online').length
  const service = SOURCE_LABEL[result.source]
  const phone = useMediaQuery('(max-width: 36em)') ?? false

  return (
    <Modal opened onClose={onCancel} title={`Online details from ${service}`} size="lg" fullScreen={phone}>
      <Stack gap="md" data-testid="review-dialog">
        <Text size="sm" c="dimmed">
          Only the fields you accept are taken over. Where you already entered something else, choose which value to
          keep.
        </Text>
        <Stack gap={0} className={classes.rows}>
          {rows.map((row) => (
            <div key={row.field} className={classes.row} data-testid={`review-${row.field}`}>
              <Group justify="space-between" gap="xs" mb={6} wrap="nowrap">
                <Text size="sm" fw={600}>
                  {row.label}
                </Text>
                {row.state === 'same' ? (
                  <Text size="sm" c="dimmed">
                    Same as yours
                  </Text>
                ) : row.state === 'new' ? (
                  <Checkbox
                    label="Use"
                    checked={choices[row.field] === 'online'}
                    onChange={(e) => choose(row.field, e.currentTarget.checked ? 'online' : 'keep')}
                    aria-label={`Use the ${row.label.toLowerCase()} of ${service}`}
                  />
                ) : (
                  <SegmentedControl
                    size="xs"
                    value={choices[row.field] ?? 'keep'}
                    onChange={(v) => choose(row.field, v as Choice)}
                    data={[
                      { value: 'keep', label: 'Keep mine' },
                      { value: 'online', label: 'Use online' },
                    ]}
                    aria-label={`Value for ${row.label.toLowerCase()}`}
                  />
                )}
              </Group>
              {row.field === 'coverImage' ? (
                <Group gap="md" align="flex-end">
                  <Cover src={row.online} size={72} alt={`Cover from ${service}`} />
                  {row.state === 'differs' && (
                    <Stack gap={2}>
                      <Text size="xs" c="dimmed">
                        Yours:
                      </Text>
                      <Cover src={row.current} size={48} />
                    </Stack>
                  )}
                </Group>
              ) : (
                <>
                  <Text size="sm" className={row.field === 'synopsis' ? classes.synopsis : undefined}>
                    {row.online}
                  </Text>
                  {row.state === 'differs' && (
                    <Text size="xs" c="dimmed" mt={4} lineClamp={3}>
                      Yours: {row.current}
                    </Text>
                  )}
                </>
              )}
            </div>
          ))}
        </Stack>
        {result.sourceLink && (
          <Text size="xs" c="dimmed">
            Source:{' '}
            <Anchor href={result.sourceLink} target="_blank" rel="noopener noreferrer">
              this entry on {result.source === 'OMDB' ? 'IMDb (via OMDb)' : service}
            </Anchor>
          </Text>
        )}
        <Group justify="space-between" gap="xs">
          <Group gap="xs">
            {onBack && (
              <Button variant="subtle" onClick={onBack}>
                Back to the results
              </Button>
            )}
            <Button
              variant="subtle"
              onClick={() => setChoices(Object.fromEntries(decidable.map((r) => [r.field, 'online'])))}
              disabled={decidable.length === 0}
            >
              Select all
            </Button>
          </Group>
          <Group gap="xs">
            <Button variant="default" onClick={onCancel}>
              Cancel
            </Button>
            <Button onClick={() => onApply(applyReview(data, result, choices))} disabled={accepted === 0}>
              {accepted === 0 ? 'Nothing selected' : `Use ${accepted} field${accepted === 1 ? '' : 's'}`}
            </Button>
          </Group>
        </Group>
      </Stack>
    </Modal>
  )
}

/** A cover image of an online service; a grey box if there is none or it cannot be loaded (offline). */
export function Cover({ src, size, alt = '' }: { src: string | null | undefined; size: number; alt?: string }) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) return <div className={classes.noCover} style={{ width: size, height: size * 1.45 }} />
  return (
    <Image
      src={src}
      alt={alt}
      w={size}
      h={size * 1.45}
      fit="cover"
      radius="sm"
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  )
}
