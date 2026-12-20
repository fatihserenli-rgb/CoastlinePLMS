import '@mantine/core/styles.css'
import '@mantine/notifications/styles.css'
import './print.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MantineProvider } from '@mantine/core'
import { ModalsProvider } from '@mantine/modals'
import { Notifications } from '@mantine/notifications'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { registerSW } from 'virtual:pwa-register'
import { routes } from './app/routes'
import { AuthProvider } from './auth/AuthContext'
import { SyncProvider } from './sync/SyncProvider'
import { theme } from './theme'

// Registers the service worker that makes PLMS installable and keeps the app shell available offline.
registerSW({ immediate: true })

const router = createBrowserRouter(routes)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MantineProvider theme={theme} defaultColorScheme="light">
      <Notifications position="top-center" limit={3} />
      <ModalsProvider>
        <AuthProvider>
          <SyncProvider>
            <RouterProvider router={router} />
          </SyncProvider>
        </AuthProvider>
      </ModalsProvider>
    </MantineProvider>
  </StrictMode>,
)
