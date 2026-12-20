import { useState } from 'react'
import { Alert, Button, Card, Center, Divider, Group, Loader, Stack, Text, TextInput, Title } from '@mantine/core'
import { Link, useNavigate, useParams } from 'react-router'
import { cleanPatron, validatePatron } from '../../patrons/patronRules'
import type { Patron, PatronData } from '../../patrons/types'
import { usePatron, usePatrons } from '../../patrons/usePatrons'
import { useSyncEngine } from '../../sync/useSync'

/** Boundary object PatronForm: new patron (FR-4) or changed details (FR-5), UC-2 steps 2–4. */
export function PatronFormPage() {
  const { id } = useParams()
  const existing = usePatron(id)
  if (id && existing === undefined) {
    return (
      <Center py="xl">
        <Loader />
      </Center>
    )
  }
  if (id && existing === null) return <Alert color="red">This patron is not known.</Alert>
  return <PatronForm key={id ?? 'new'} existing={existing ?? undefined} />
}

function PatronForm({ existing }: { existing?: Patron }) {
  const engine = useSyncEngine()
  const navigate = useNavigate()
  const others = usePatrons()
  const [data, setData] = useState<PatronData>(() =>
    existing ? { name: existing.name, email: existing.email, phone: existing.phone } : { name: '', email: null, phone: null },
  )
  // errors appear after the first attempt to save and then follow the entries (as in the item form)
  const [triedToSave, setTriedToSave] = useState(false)
  const [saving, setSaving] = useState(false)
  const errors = triedToSave ? validatePatron(data, others ?? [], existing?.id) : {}
  const set = (key: keyof PatronData, value: string) =>
    setData((d) => ({ ...d, [key]: key === 'name' ? value : value || null }))

  const save = async () => {
    setTriedToSave(true)
    if (Object.keys(validatePatron(data, others ?? [], existing?.id)).length > 0) return
    setSaving(true)
    const clean = cleanPatron(data)
    if (existing) {
      // FR-5: only the changed details are sent; the loan history is not touched
      const changes: Partial<PatronData> = {}
      for (const key of ['name', 'email', 'phone'] as const) {
        if (clean[key] !== existing[key]) Object.assign(changes, { [key]: clean[key] })
      }
      if (Object.keys(changes).length > 0) await engine.enqueue('UpdatePatron', { id: existing.id, changes })
      navigate(`/patrons/${existing.id}`)
    } else {
      const id = crypto.randomUUID()
      await engine.enqueue('AddPatron', { id, ...clean })
      navigate(`/patrons/${id}`, { replace: true })
    }
  }

  return (
    <Stack gap="lg" maw={640}>
      <Title order={2}>{existing ? `Edit ${existing.name}` : 'New patron'}</Title>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <Stack gap="lg">
          <Card withBorder padding="lg">
            <Stack gap="md">
              <TextInput
                label="Name"
                required
                autoComplete="off"
                value={data.name}
                onChange={(e) => set('name', e.currentTarget.value)}
                error={errors.name}
              />
              <Text size="sm" c="dimmed">
                At least one way to reach the patron: an e-mail address or a phone number (FR-4).
              </Text>
              <TextInput
                label="E-mail address"
                type="email"
                autoComplete="off"
                value={data.email ?? ''}
                onChange={(e) => set('email', e.currentTarget.value)}
                error={errors.email}
                description="Also used for reminders and, later, for the patron's own login"
              />
              <TextInput
                label="Phone number"
                type="tel"
                autoComplete="off"
                placeholder="+90 5xx xxx xx xx"
                value={data.phone ?? ''}
                onChange={(e) => set('phone', e.currentTarget.value)}
                error={errors.phone}
              />
            </Stack>
          </Card>
          {Object.keys(errors).length > 0 && (
            <Alert color="red" variant="light" role="alert">
              Some entries are missing or not valid. Correct the marked fields and save again.
            </Alert>
          )}
          <Divider />
          <Group justify="flex-end">
            <Button variant="default" component={Link} to={existing ? `/patrons/${existing.id}` : '/patrons'}>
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
