import { useState } from 'react'
import { Button, Group, Modal, PasswordInput, Stack, Text, TextInput } from '@mantine/core'
import { IconTrash } from '@tabler/icons-react'
import { useNavigate } from 'react-router'
import { useAuth, useMe } from '../../auth/useAuth'
import { ErrorAlert } from '../../components/ErrorAlert'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'

const CONFIRM_WORD = 'DELETE'

/**
 * NFR-26 (KVKK): deletes the account with the library and all its data, on the server (with the automatic backups)
 * and on this device. The password and the word DELETE confirm it.
 */
export function DeleteAccountButton() {
  const online = useOnlineStatus()
  const [opened, setOpened] = useState(false)
  return (
    <>
      <Button color="red" variant="subtle" leftSection={<IconTrash size={18} />} onClick={() => setOpened(true)} disabled={!online}>
        Delete account…
      </Button>
      {opened && <DeleteAccountDialog onClose={() => setOpened(false)} />}
    </>
  )
}

function DeleteAccountDialog({ onClose }: { onClose: () => void }) {
  const me = useMe()
  const { deleteAccount } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [word, setWord] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      await deleteAccount(password)
      navigate('/login', { replace: true })
    } catch (e) {
      setError(e)
      setBusy(false)
    }
  }

  return (
    <Modal opened onClose={onClose} title="Delete the account?" size="md">
      <Stack gap="sm">
        <Text size="sm">
          The account <b>{me.user.email}</b> and the library <b>{me.library.name}</b> are deleted with all their data:
          the catalog, the patrons and their personal data, loans, fines, lists, progress and the automatic backups. All
          devices are logged out. This cannot be undone – save a backup first if you may need the data again.
        </Text>
        <ErrorAlert error={error} />
        <PasswordInput label="Your password" value={password} onChange={(e) => setPassword(e.currentTarget.value)} data-autofocus />
        <TextInput
          label={`Type ${CONFIRM_WORD} to confirm`}
          value={word}
          onChange={(e) => setWord(e.currentTarget.value)}
          autoComplete="off"
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button color="red" onClick={() => void submit()} loading={busy} disabled={!password || word.trim() !== CONFIRM_WORD}>
            Delete account and data
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
