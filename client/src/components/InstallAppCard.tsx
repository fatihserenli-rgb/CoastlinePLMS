import { Button, Card, List, Text, Title } from '@mantine/core'
import { IconDownload } from '@tabler/icons-react'
import { useInstallPrompt } from '../hooks/useInstallPrompt'

/** Lets the user install PLMS like a native application (NFR-24). */
export function InstallAppCard() {
  const { state, install } = useInstallPrompt()
  // the desktop app (step 16) is PLMS installed already; its preload gives the page window.plmsDesktop
  const desktopApp = typeof window !== 'undefined' && 'plmsDesktop' in window

  return (
    <Card withBorder padding="lg" data-testid="install-card">
      <Title order={4} mb="sm">
        Install PLMS
      </Title>
      {desktopApp && <Text data-testid="desktop-app">You are using the PLMS desktop app.</Text>}
      {!desktopApp && state === 'installed' && <Text>PLMS is running as an installed application on this device.</Text>}
      {!desktopApp && state === 'available' && (
        <>
          <Text mb="md">Install PLMS on this device to start it like a native application.</Text>
          <Button leftSection={<IconDownload size={18} />} onClick={() => void install()}>
            Install app
          </Button>
        </>
      )}
      {!desktopApp && state === 'ios' && (
        <>
          <Text mb="xs">To install PLMS on iPhone or iPad:</Text>
          <List size="sm">
            <List.Item>Tap the Share button in Safari.</List.Item>
            <List.Item>Choose “Add to Home Screen”.</List.Item>
          </List>
        </>
      )}
      {!desktopApp && state === 'unavailable' && (
        <Text size="sm" c="dimmed">
          The browser does not offer installation right now. It may already be installed, or you can use the install
          icon in the address bar or the browser menu (“Install app” / “Add to Home screen”).
        </Text>
      )}
    </Card>
  )
}
