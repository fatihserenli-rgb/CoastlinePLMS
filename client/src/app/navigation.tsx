import type { ReactNode } from 'react'
import {
  IconBarcode,
  IconBooks,
  IconCash,
  IconChartBar,
  IconClockHour4,
  IconHome,
  IconListDetails,
  IconSettings,
  IconTransfer,
  IconUsers,
} from '@tabler/icons-react'

export interface NavItem {
  path: string
  label: string
  icon: ReactNode
  /** Roadmap step (docs/YOL_HARITASI.md) in which the view gets its content. */
  comingInStep?: number
  /** Short description shown on the placeholder page until the view is implemented. */
  description: string
}

const icon = (Icon: typeof IconHome) => <Icon size={20} stroke={1.7} />

/** The main views of NFR-3, in the order of the side menu (Figure 3.16). */
export const mainViews: NavItem[] = [
  { path: '/', label: 'Dashboard', icon: icon(IconHome), description: 'Overview of the library.' },
  {
    path: '/catalog',
    label: 'Catalog',
    icon: icon(IconBooks),
    description: 'Books and DVDs with their copies, search and filters (FR-9 – FR-20).',
  },
  {
    path: '/patrons',
    label: 'Patrons',
    icon: icon(IconUsers),
    description: 'People who borrow from the library (FR-4 – FR-7).',
  },
  {
    path: '/loans',
    label: 'Loans',
    icon: icon(IconTransfer),
    description: 'Lending, returning and renewing copies (FR-27 – FR-35).',
  },
  {
    path: '/reservations',
    label: 'Reservations',
    icon: icon(IconClockHour4),
    description: 'Reservation queues and holds (FR-36 – FR-40).',
  },
  {
    path: '/fines',
    label: 'Fines',
    icon: icon(IconCash),
    description: 'Fines, payments and waivers (FR-41 – FR-45).',
  },
  {
    path: '/lists',
    label: 'Lists',
    icon: icon(IconListDetails),
    description: 'Custom lists such as "To read" (FR-55 – FR-58, FR-73).',
  },
  {
    path: '/reports',
    label: 'Reports',
    icon: icon(IconChartBar),
    description: 'Inventory, overdue loans, fines, most borrowed items and statistics (FR-48, FR-64).',
  },
  {
    path: '/settings',
    label: 'Settings',
    icon: icon(IconSettings),
    description: 'Account, library policy, devices and data (FR-3, FR-65, FR-82).',
  },
]

/** The camera scanner, reached from the centre button of the phone bar (Figure 3.19). */
export const scanView: NavItem = {
  path: '/scan',
  label: 'Scan',
  icon: icon(IconBarcode),
  description: 'Scan the barcode of a book with the camera (FR-13, NFR-21).',
}

/** Items of the bottom bar on phones: Home, Catalog, [Scan], Lists, More (Figure 3.19). */
export const phoneBarPaths = ['/', '/catalog', '/lists']

/** Views reached through "More" on phones. */
export const moreViews = mainViews.filter((v) => !phoneBarPaths.includes(v.path))

export function findView(pathname: string): NavItem | undefined {
  return [...mainViews, scanView].find((v) =>
    v.path === '/' ? pathname === '/' : pathname === v.path || pathname.startsWith(v.path + '/'),
  )
}
