import type { RouteObject } from 'react-router'
import { RedirectIfAuthenticated, RequireAuth, RequireRole } from '../auth/RequireAuth'
import { AcceptInvitationPage } from '../pages/auth/AcceptInvitationPage'
import { PatronLayout } from '../pages/patron/PatronLayout'
import { MyAccountPage } from '../pages/patron/MyAccountPage'
import { PatronCatalogPage } from '../pages/patron/PatronCatalogPage'
import { PatronItemPage } from '../pages/patron/PatronItemPage'
import { PatronSettingsPage } from '../pages/patron/PatronSettingsPage'
import { DashboardPage } from '../pages/DashboardPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { PlaceholderPage } from '../pages/PlaceholderPage'
import { SettingsPage } from '../pages/SettingsPage'
import { CatalogPage } from '../pages/catalog/CatalogPage'
import { MediaItemFormPage } from '../pages/catalog/MediaItemFormPage'
import { MediaItemPage } from '../pages/catalog/MediaItemPage'
import { ScanPage } from '../pages/catalog/ScanPage'
import { PatronFormPage } from '../pages/patrons/PatronFormPage'
import { PatronPage } from '../pages/patrons/PatronPage'
import { PatronsPage } from '../pages/patrons/PatronsPage'
import { LoansPage } from '../pages/loans/LoansPage'
import { FinesPage } from '../pages/fines/FinesPage'
import { ReservationsPage } from '../pages/reservations/ReservationsPage'
import { ReportsPage } from '../pages/reports/ReportsPage'
import { ListPage } from '../pages/lists/ListPage'
import { ListsPage } from '../pages/lists/ListsPage'
import { ForgotPasswordPage } from '../pages/auth/ForgotPasswordPage'
import { LoginPage } from '../pages/auth/LoginPage'
import { RegisterPage } from '../pages/auth/RegisterPage'
import { ResetPasswordPage } from '../pages/auth/ResetPasswordPage'
import { VerifyEmailPage } from '../pages/auth/VerifyEmailPage'
import { AppLayout } from './AppLayout'
import { mainViews, scanView } from './navigation'

const placeholders: RouteObject[] = [...mainViews, scanView]
  .filter((v) => v.comingInStep !== undefined)
  .map((view) => ({ path: view.path.slice(1), element: <PlaceholderPage view={view} /> }))

export const routes: RouteObject[] = [
  // Account pages, reachable without login (UC-1, UC-21, UC-22)
  { path: '/login', element: <RedirectIfAuthenticated><LoginPage /></RedirectIfAuthenticated> },
  { path: '/register', element: <RedirectIfAuthenticated><RegisterPage /></RedirectIfAuthenticated> },
  { path: '/forgot-password', element: <RedirectIfAuthenticated><ForgotPasswordPage /></RedirectIfAuthenticated> },
  { path: '/reset-password', element: <ResetPasswordPage /> },
  { path: '/verify-email', element: <VerifyEmailPage /> },
  { path: '/accept-invitation', element: <AcceptInvitationPage /> },
  // Patron self-service (FR-8): the own account, the catalog, renewing and reserving
  {
    path: '/my',
    element: (
      <RequireAuth>
        <RequireRole role="PATRON">
          <PatronLayout />
        </RequireRole>
      </RequireAuth>
    ),
    children: [
      { index: true, element: <MyAccountPage /> },
      { path: 'catalog', element: <PatronCatalogPage /> },
      { path: 'catalog/:id', element: <PatronItemPage /> },
      { path: 'settings', element: <PatronSettingsPage /> },
    ],
  },
  // The library itself: only after login (FR-1)
  {
    path: '/',
    element: (
      <RequireAuth>
        <RequireRole role="LIBRARIAN">
          <AppLayout />
        </RequireRole>
      </RequireAuth>
    ),
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: 'catalog', element: <CatalogPage /> },
      { path: 'catalog/new', element: <MediaItemFormPage /> },
      { path: 'catalog/:id', element: <MediaItemPage /> },
      { path: 'catalog/:id/edit', element: <MediaItemFormPage /> },
      { path: 'scan', element: <ScanPage /> },
      { path: 'patrons', element: <PatronsPage /> },
      { path: 'patrons/new', element: <PatronFormPage /> },
      { path: 'patrons/:id', element: <PatronPage /> },
      { path: 'patrons/:id/edit', element: <PatronFormPage /> },
      { path: 'loans', element: <LoansPage /> },
      { path: 'reservations', element: <ReservationsPage /> },
      { path: 'fines', element: <FinesPage /> },
      { path: 'reports', element: <ReportsPage /> },
      { path: 'reports/:report', element: <ReportsPage /> },
      { path: 'lists', element: <ListsPage /> },
      { path: 'lists/:id', element: <ListPage /> },
      ...placeholders,
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]
