/** Custom lists as the server sends them (server: ListSync.CustomListView). */

/** FR-58: how a list is shown. */
export type ListSort = 'MANUAL' | 'TITLE' | 'CREATOR' | 'DATE_ADDED' | 'RATING'

export const LIST_SORT_LABEL: Record<ListSort, string> = {
  MANUAL: 'My order',
  TITLE: 'Title',
  CREATOR: 'Creator',
  DATE_ADDED: 'Date added',
  RATING: 'My rating',
}

export interface ListEntry {
  mediaItemId: string
  addedAt: string
}

export interface CustomList {
  id: string
  name: string
  description: string | null
  sortOrder: ListSort
  createdOn: string
  /** in the manual order */
  entries: ListEntry[]
  createdAt: string
  updatedAt: string
  version: number
}
