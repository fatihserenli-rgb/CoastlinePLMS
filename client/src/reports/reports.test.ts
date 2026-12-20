import { describe, expect, it } from 'vitest'
import { copy, fine, item, loan, reservation } from '../test/library'
import { inPeriod, inventory, mostBorrowed, outstandingFines, overdueLoans, patronHistory, presetPeriod } from './reports'

// UC-13 Monitor Inventory (FR-46, FR-48) and UC-17 View Reports (FR-64)

const dune = item('dune', 'Dune')
const hobbit = { ...item('hobbit', 'The Hobbit'), lowStockThreshold: 2 }
const solaris = { ...item('solaris', 'Solaris'), kind: 'DVD' as const, lowStockThreshold: 1 }

describe('inventory (FR-48, UC-13)', () => {
  it('counts the collection and lists the items in low stock', () => {
    const copies = [
      copy('d1', 'dune', 1, 'ON_LOAN'),
      copy('d2', 'dune', 2),
      { ...copy('h1', 'hobbit', 1, 'LOST'), condition: 'DAMAGED' as const },
      copy('h2', 'hobbit', 2, 'HELD'),
      copy('s1', 'solaris', 1),
    ]
    const loans = [loan('l1', 'd1', 'dune', 'mehmet', '2026-11-01')] // due 15.11.
    const inv = inventory([dune, hobbit, solaris], copies, loans, '2026-11-16')
    expect(inv).toMatchObject({
      items: 3,
      books: 2,
      dvds: 1,
      copies: 5,
      available: 2,
      onLoan: 1,
      held: 1,
      lost: 1,
      damaged: 1,
      overdueLoans: 1,
    })
    // The Hobbit: 0 of 2 available, threshold 2; Solaris has 1 available = its threshold; Dune has no threshold
    expect(inv.lowStock.map((r) => [r.item.title, r.available, r.owned, r.threshold])).toEqual([['The Hobbit', 0, 2, 2]])
  })

  it('is empty for an empty library (UC-17 3a)', () => {
    expect(inventory([], [], [], '2026-11-16')).toMatchObject({ items: 0, copies: 0, lowStock: [] })
  })
})

describe('reports (FR-64, UC-17)', () => {
  const loans = [
    loan('l1', 'd1', 'dune', 'mehmet', '2026-11-01'), // due 15.11.
    loan('l2', 's1', 'solaris', 'elif', '2026-10-20'), // due 03.11.
    loan('l3', 'd2', 'dune', 'elif', '2026-09-01', { returnDate: '2026-09-20' }), // 5 days late
    loan('l4', 'h1', 'hobbit', 'mehmet', '2026-01-10', { returnDate: '2026-01-20' }),
    loan('l5', 'd1', 'dune', 'zeynep', '2025-12-01', { returnDate: '2025-12-10' }),
  ]

  it('periods: last 30 days, this year, everything', () => {
    expect(presetPeriod('LAST_30', '2026-11-19')).toEqual({ from: '2026-10-21', to: '2026-11-19' })
    expect(presetPeriod('THIS_YEAR', '2026-11-19')).toEqual({ from: '2026-01-01', to: '2026-11-19' })
    expect(presetPeriod('ALL', '2026-11-19')).toEqual({ from: null, to: null })
    expect(inPeriod('2026-01-01', presetPeriod('THIS_YEAR', '2026-11-19'))).toBe(true)
    expect(inPeriod('2025-12-31', presetPeriod('THIS_YEAR', '2026-11-19'))).toBe(false)
  })

  it('overdue loans: the longest overdue first, with the fine so far (decision 4)', () => {
    const rows = overdueLoans(loans, '2026-11-19')
    expect(rows.map((r) => [r.loan.id, r.daysLate, r.fineSoFar])).toEqual([
      ['l2', 16, 30], // (16 - 1) × 2 TL
      ['l1', 4, 6], // scenario lateReturnWithFine
    ])
    expect(overdueLoans(loans, '2026-11-03')).toEqual([])
  })

  it('outstanding fines by patron, the largest total first; paid and waived ones are left out', () => {
    const fines = [
      fine('f1', 'mehmet', 'l1', 6),
      fine('f2', 'elif', 'l3', 8, { outstandingAmount: 3.5, status: 'PARTIALLY_PAID' }),
      fine('f3', 'elif', 'l2', 30, { kind: 'REPLACEMENT' }),
      fine('f4', 'zeynep', 'l5', 2, { outstandingAmount: 0, status: 'PAID' }),
      fine('f5', 'mehmet', 'l4', 4, { status: 'WAIVED' }),
    ]
    const report = outstandingFines(fines)
    expect(report.map((p) => [p.patronId, p.total, p.fines.length])).toEqual([
      ['elif', 33.5, 2],
      ['mehmet', 6, 1],
    ])
    expect(outstandingFines(fines, { from: '2026-12-01', to: null })).toEqual([])
  })

  it('most borrowed items in a period', () => {
    expect(mostBorrowed(loans, { from: null, to: null })).toEqual([
      { mediaItemId: 'dune', loans: 3 },
      { mediaItemId: 'solaris', loans: 1 },
      { mediaItemId: 'hobbit', loans: 1 },
    ])
    expect(mostBorrowed(loans, presetPeriod('THIS_YEAR', '2026-11-19'))).toEqual([
      { mediaItemId: 'dune', loans: 2 },
      { mediaItemId: 'solaris', loans: 1 },
      { mediaItemId: 'hobbit', loans: 1 },
    ])
    expect(mostBorrowed(loans, presetPeriod('ALL', '2026-11-19'), 1)).toHaveLength(1)
  })

  it('the borrowing history of a patron', () => {
    const fines = [fine('f2', 'elif', 'l3', 8, { outstandingAmount: 3.5, status: 'PARTIALLY_PAID', issueDate: '2026-09-20' })]
    const reservations = [reservation('r1', 'dune', 'elif', '2026-11-08')]
    const h = patronHistory('elif', loans, fines, reservations, { from: null, to: null })
    expect(h.loans.map((l) => l.id)).toEqual(['l2', 'l3'])
    expect(h.summary).toEqual({ loans: 2, active: 1, returnedLate: 1, fined: 8, owed: 3.5, reservations: 1 })
    // only October and later
    const later = patronHistory('elif', loans, fines, reservations, { from: '2026-10-01', to: null })
    expect(later.summary).toMatchObject({ loans: 1, returnedLate: 0, fined: 0, reservations: 1 })
    // UC-17 3a: nothing for this patron
    expect(patronHistory('can', loans, fines, reservations, { from: null, to: null }).summary.loans).toBe(0)
  })
})
