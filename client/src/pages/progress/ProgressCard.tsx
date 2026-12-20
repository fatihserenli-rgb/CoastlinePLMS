import { useState } from 'react'
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Modal,
  NumberInput,
  Progress as ProgressBar,
  Rating,
  Stack,
  Table,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core'
import { modals } from '@mantine/modals'
import { notifications } from '@mantine/notifications'
import { IconBook2, IconHistory, IconRefresh, IconStar, IconTrash } from '@tabler/icons-react'
import type { MediaItem } from '../../catalog/types'
import { useToday } from '../../hooks/useToday'
import { showDate } from '../../loans/loanRules'
import {
  formatDuration,
  logSession,
  MAX_REVIEW,
  milestoneMessage,
  percent,
  positionText,
  sessionRefusal,
  summarize,
  totalOf,
  unit,
  type ProgressRefusal,
} from '../../progress/progressRules'
import { PROGRESS_STATUS_COLOR, PROGRESS_STATUS_LABEL, type Progress, type ProgressSession } from '../../progress/types'
import { markAnnounced, useProgress } from '../../progress/useProgress'
import { useSyncEngine } from '../../sync/useSync'

/**
 * The reading or viewing progress of a media item (Figure 3.17, UC-15): status, position, percentage, remaining
 * amount and – for books – the estimated remaining reading time (FR-61); "Log session" (FR-59, FR-60), the rating and
 * review of a completed item (FR-63), restarting it (UC-15 4a) and the session history (FR-76).
 */
export function ProgressCard({ item }: { item: MediaItem }) {
  const progress = useProgress(item.id)
  const engine = useSyncEngine()
  const today = useToday()
  const [logging, setLogging] = useState(false)
  const [reviewing, setReviewing] = useState<'completed' | 'edit' | null>(null)
  const [history, setHistory] = useState(false)
  if (progress === undefined) return null
  const p = progress ?? undefined
  const s = summarize(item, p)
  const book = item.kind === 'BOOK'
  const sessions = p?.sessions ?? []

  const restart = () =>
    modals.openConfirmModal({
      title: `Restart “${item.title}”?`,
      children: (
        <Text size="sm">
          The progress starts again from the beginning. The sessions of the earlier {book ? 'reading' : 'viewing'} stay
          in the history.
        </Text>
      ),
      labels: { confirm: 'Restart', cancel: 'Cancel' },
      onConfirm: () => void engine.enqueue('RestartProgress', { id: item.id, date: today }),
    })

  return (
    <Card withBorder padding="lg" data-testid="progress-card">
      <Group justify="space-between" mb="sm" gap="xs">
        <Group gap="xs">
          <Title order={4}>Progress</Title>
          <Badge variant="light" color={PROGRESS_STATUS_COLOR[s.status]} data-testid="progress-status">
            {PROGRESS_STATUS_LABEL[s.status]}
          </Badge>
        </Group>
        <Group gap="xs">
          {s.status === 'COMPLETED' ? (
            <>
              <Button size="xs" variant="light" leftSection={<IconStar size={16} />} onClick={() => setReviewing('edit')}>
                Rate & review
              </Button>
              <Button size="xs" variant="subtle" leftSection={<IconRefresh size={16} />} onClick={restart}>
                Restart
              </Button>
            </>
          ) : (
            <Button size="xs" leftSection={<IconBook2 size={16} />} onClick={() => setLogging(true)}>
              Log session
            </Button>
          )}
        </Group>
      </Group>

      {s.status === 'NOT_STARTED' && (
        <Text size="sm" c="dimmed">
          {book ? 'Not read yet.' : 'Not watched yet.'} Use “Log session” after {book ? 'reading' : 'watching'}.
          {s.total == null && ` You enter the ${book ? 'number of pages' : 'runtime'} with the first session.`}
        </Text>
      )}

      {s.status === 'IN_PROGRESS' && (
        <Stack gap={6}>
          <Group justify="space-between" gap="xs">
            <Text fw={600} data-testid="progress-position">
              {positionText(s.position, s.total, item.kind)}
            </Text>
            <Text fw={700} c="blue.7" data-testid="progress-percent">
              {s.percent} %
            </Text>
          </Group>
          <ProgressBar value={s.percent} size="lg" radius="xl" aria-label={`${s.percent} % completed`} />
          {s.remaining != null && (
            <Text size="sm" data-testid="progress-remaining">
              {s.remaining} {unit(item.kind)} remaining
              {s.minutesLeft != null && (
                <Text span size="sm" c="dimmed" data-testid="progress-estimate">
                  {' '}
                  · {formatDuration(s.minutesLeft)} of reading left ({s.pagesPerHour} pages per hour)
                </Text>
              )}
            </Text>
          )}
          {book && s.minutesLeft == null && (
            <Text size="xs" c="dimmed">
              Enter the duration of a session to see the estimated reading time.
            </Text>
          )}
          {p?.lastSessionOn && (
            <Text size="xs" c="dimmed">
              {p.round > 1 ? `Reading no. ${p.round} · ` : ''}Started {p.startedOn ? showDate(p.startedOn) : '–'} ·
              last session {showDate(p.lastSessionOn)}
            </Text>
          )}
        </Stack>
      )}

      {s.status === 'COMPLETED' && (
        <Stack gap={6}>
          <Text fw={600} data-testid="progress-position">
            {positionText(s.position, s.total, item.kind)} · completed
            {p?.completedOn ? ` on ${showDate(p.completedOn)}` : ''}
          </Text>
          <ProgressBar value={100} size="lg" radius="xl" color="teal" aria-label="100 % completed" />
          {p?.review ? (
            <Text size="sm" style={{ whiteSpace: 'pre-wrap' }} data-testid="progress-review">
              “{p.review}”
            </Text>
          ) : (
            <Text size="sm" c="dimmed">
              No review yet.
            </Text>
          )}
        </Stack>
      )}

      {sessions.length > 0 && (
        <Group mt="sm">
          <Button
            variant="subtle"
            size="xs"
            leftSection={<IconHistory size={16} />}
            onClick={() => setHistory((h) => !h)}
            px={4}
          >
            {history ? 'Hide history' : `History (${sessions.length} session${sessions.length === 1 ? '' : 's'})`}
          </Button>
        </Group>
      )}
      {history && p && <SessionHistory item={item} progress={p} />}

      {logging && (
        <LogSessionDialog
          item={item}
          progress={p}
          onClose={() => setLogging(false)}
          onCompleted={() => setReviewing('completed')}
        />
      )}
      {reviewing && <ReviewDialog item={item} progress={p} justCompleted={reviewing === 'completed'} onClose={() => setReviewing(null)} />}
    </Card>
  )
}

/** FR-76: the sessions with date, amount and duration, the newest first; a mistyped session can be deleted. */
function SessionHistory({ item, progress }: { item: MediaItem; progress: Progress }) {
  const engine = useSyncEngine()
  const book = item.kind === 'BOOK'
  const rows = [...progress.sessions].reverse()
  const remove = (s: ProgressSession) =>
    modals.openConfirmModal({
      title: 'Delete this session?',
      children: (
        <Text size="sm">
          {s.round === progress.round
            ? `The ${s.amount} ${unit(item.kind)} of ${showDate(s.date)} are taken back from the progress.`
            : `The session of ${showDate(s.date)} belongs to an earlier ${book ? 'reading' : 'viewing'}; only the history changes.`}
        </Text>
      ),
      labels: { confirm: 'Delete', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: () =>
        void engine.enqueue('DeleteSession', { id: item.id, sessionId: s.id, total: totalOf(item) }),
    })
  return (
    <Table.ScrollContainer minWidth={520} mt="xs">
      <Table verticalSpacing={4} data-testid="session-history">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Date</Table.Th>
            <Table.Th>{book ? 'Pages' : 'Minutes'}</Table.Th>
            <Table.Th>Position</Table.Th>
            {book && <Table.Th>Duration</Table.Th>}
            <Table.Th>{book ? 'Chapters' : 'Scenes'}</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map((s) => (
            <Table.Tr key={s.id} data-testid="session-row" c={s.round === progress.round ? undefined : 'dimmed'}>
              <Table.Td>
                {showDate(s.date)}
                {s.round !== progress.round && (
                  <Text span size="xs">
                    {' '}
                    (reading {s.round})
                  </Text>
                )}
              </Table.Td>
              <Table.Td>{s.amount}</Table.Td>
              <Table.Td>{s.positionAfter}</Table.Td>
              {book && <Table.Td>{s.durationMinutes ? `${s.durationMinutes} min` : '–'}</Table.Td>}
              <Table.Td>{s.sections ?? '–'}</Table.Td>
              <Table.Td ta="right">
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="sm"
                  onClick={() => remove(s)}
                  aria-label={`Delete the session of ${showDate(s.date)}`}
                >
                  <IconTrash size={14} />
                </ActionIcon>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  )
}

const num = (v: number | string): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** Which field a refusal belongs to. */
function fieldOf(r: ProgressRefusal | null): 'total' | 'amount' | 'duration' | 'sections' | 'date' | 'form' | null {
  if (!r) return null
  if (/page count|runtime/.test(r.message)) return 'total'
  if (/pages read|minutes watched/.test(r.message)) return 'amount'
  if (/duration/.test(r.message)) return 'duration'
  if (/chapters|scenes/.test(r.message)) return 'sections'
  if (/date/.test(r.message)) return 'date'
  return 'form'
}

/**
 * UC-15 steps 1–4: "Log session" – pages (and optionally chapters and duration) of a book, minutes (and optionally
 * scenes) of a DVD. Shows what the session will change; more than is left is capped at the total (FR-62).
 */
function LogSessionDialog({
  item,
  progress,
  onClose,
  onCompleted,
}: {
  item: MediaItem
  progress: Progress | undefined
  onClose: () => void
  onCompleted: () => void
}) {
  const engine = useSyncEngine()
  const today = useToday()
  const book = item.kind === 'BOOK'
  const knownTotal = totalOf(item)
  const [totalInput, setTotalInput] = useState<number | string>('')
  const [amount, setAmount] = useState<number | string>('')
  const [sections, setSections] = useState('')
  const [duration, setDuration] = useState<number | string>('')
  const [date, setDate] = useState(today)
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)

  const total = knownTotal ?? num(totalInput)
  const position = progress?.currentPosition ?? 0
  const input = {
    kind: item.kind,
    total,
    position,
    status: progress?.status ?? 'NOT_STARTED',
    amount: num(amount),
    durationMinutes: book ? num(duration) : null,
    sections,
    date,
    today,
  } as const
  const refusal = sessionRefusal(input)
  const field = fieldOf(refusal)
  const error = (f: string) => (tried && field === f ? refusal!.message : undefined)
  const logged = !refusal && total ? logSession(total, position, num(amount)!) : null

  const save = async () => {
    setTried(true)
    if (refusal || !logged || !total) return
    setBusy(true)
    const value = num(amount)!
    if (knownTotal == null) {
      await engine.enqueue('UpdateMediaItem', {
        id: item.id,
        changes: book ? { pageCount: total } : { runtimeMinutes: total },
      })
    }
    await engine.enqueue('LogSession', {
      id: item.id,
      sessionId: crypto.randomUUID(),
      date,
      amount: value,
      sections: sections.trim() || null,
      durationMinutes: book ? num(duration) : null,
      total,
    })
    if (logged.capped) {
      // FR-62: the librarian is told
      notifications.show({
        color: 'yellow',
        title: 'Position set to the end',
        message: `You entered ${value} ${unit(item.kind)}, but only ${total - position} were left. “${item.title}” is now at ${positionText(total, total, item.kind)}.`,
        autoClose: 8000,
      })
    }
    if (logged.milestone) {
      // FR-75; also offline (scenario logReadingOnTheTrain)
      markAnnounced(item.id)
      notifications.show({
        color: 'teal',
        title: 'Milestone',
        message: milestoneMessage(logged.milestone, item.title, item.kind, logged.position, total),
        autoClose: 6000,
      })
    }
    onClose()
    if (logged.status === 'COMPLETED') onCompleted()
  }

  return (
    <Modal opened onClose={onClose} title={`Log session – ${item.title}`} size="md" closeOnClickOutside={false}>
      <Stack gap="sm">
        <Text size="sm" c="dimmed">
          {progress && progress.status !== 'NOT_STARTED'
            ? `Now at ${positionText(position, total, item.kind)}${total ? ` (${percent(position, total)} %)` : ''}.`
            : `You have not logged a session of this ${book ? 'book' : 'DVD'} yet.`}
        </Text>
        {field === 'form' && tried && (
          <Alert color="red" variant="light" title={refusal!.message}>
            {refusal!.hint}
          </Alert>
        )}
        {knownTotal == null && (
          <NumberInput
            label={book ? 'Number of pages of the book' : 'Runtime in minutes'}
            description="Needed once; it is saved with the item."
            value={totalInput}
            onChange={setTotalInput}
            min={1}
            allowDecimal={false}
            error={error('total')}
          />
        )}
        <NumberInput
          label={book ? 'Pages read' : 'Minutes watched'}
          value={amount}
          onChange={setAmount}
          min={1}
          allowDecimal={false}
          data-autofocus
          error={error('amount')}
        />
        <TextInput
          label={book ? 'Chapters (optional)' : 'Scenes (optional)'}
          placeholder={book ? 'e.g. 12–14' : 'e.g. the docking scene'}
          value={sections}
          onChange={(e) => setSections(e.currentTarget.value)}
          error={error('sections')}
        />
        {book && (
          <NumberInput
            label="Duration in minutes (optional)"
            description="Used for the estimated reading time."
            value={duration}
            onChange={setDuration}
            min={1}
            allowDecimal={false}
            error={error('duration')}
          />
        )}
        <TextInput
          type="date"
          label="Date"
          value={date}
          max={today}
          onChange={(e) => setDate(e.currentTarget.value || today)}
          error={error('date')}
        />
        {logged && (
          <Text size="sm" data-testid="session-preview">
            Afterwards: {positionText(logged.position, total, item.kind)} ({percent(logged.position, total!)} %)
            {logged.status === 'COMPLETED' ? ' – completed' : ''}
          </Text>
        )}
        {logged?.capped && (
          <Alert color="yellow" variant="light" data-testid="session-capped">
            Only {total! - position} {unit(item.kind)} are left. The position will be set to the end (
            {positionText(total!, total, item.kind)}).
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={busy}>
            Save session
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/** FR-63: the personal rating (stored with the item) and a review of a completed item. */
function ReviewDialog({
  item,
  progress,
  justCompleted,
  onClose,
}: {
  item: MediaItem
  progress: Progress | undefined
  justCompleted: boolean
  onClose: () => void
}) {
  const engine = useSyncEngine()
  const [rating, setRating] = useState(item.personalRating ?? 0)
  const [review, setReview] = useState(progress?.review ?? '')
  const tooLong = review.trim().length > MAX_REVIEW

  const save = async () => {
    if (tooLong) return
    if ((rating || null) !== item.personalRating)
      await engine.enqueue('UpdateMediaItem', { id: item.id, changes: { personalRating: rating || null } })
    if ((review.trim() || null) !== (progress?.review ?? null))
      await engine.enqueue('ReviewItem', { id: item.id, review: review.trim() || null })
    onClose()
  }

  return (
    <Modal
      opened
      onClose={onClose}
      title={justCompleted ? `You completed “${item.title}”` : `Rate & review “${item.title}”`}
      size="md"
    >
      <Stack gap="md">
        {justCompleted && (
          <Text size="sm">How did you like it? Give it a rating and, if you like, write a few words about it.</Text>
        )}
        <Group gap="sm" data-testid="review-rating">
          <Text size="sm" fw={500}>
            My rating
          </Text>
          <Rating value={rating} onChange={setRating} size="lg" aria-label="My rating" />
        </Group>
        <Textarea
          label="Review (optional)"
          value={review}
          onChange={(e) => setReview(e.currentTarget.value)}
          autosize
          minRows={3}
          maxRows={8}
          error={tooLong ? `The review can have at most ${MAX_REVIEW} characters.` : undefined}
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {justCompleted ? 'Later' : 'Cancel'}
          </Button>
          <Button onClick={() => void save()}>Save</Button>
        </Group>
      </Stack>
    </Modal>
  )
}
