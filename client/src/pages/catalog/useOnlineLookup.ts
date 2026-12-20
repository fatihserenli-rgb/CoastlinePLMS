import { useRef, useState } from 'react'
import { lookup, type LookupQuery, type MetadataResult } from '../../catalog/metadata'

export type LookupState =
  | { kind: 'idle' }
  | { kind: 'loading'; query: LookupQuery }
  | { kind: 'error'; query: LookupQuery; error: unknown }
  | { kind: 'none'; query: LookupQuery }
  | { kind: 'choose'; query: LookupQuery; results: MetadataResult[] }
  | { kind: 'review'; query: LookupQuery; results: MetadataResult[]; result: MetadataResult }

/**
 * UC-4 Retrieve Online Metadata (FR-21 – FR-25): asks the online service, lets the librarian pick the right
 * result and review it. While waiting, the form stays usable (NFR-10).
 */
export function useOnlineLookup() {
  const [state, setState] = useState<LookupState>({ kind: 'idle' })
  const generation = useRef(0)

  const start = async (query: LookupQuery) => {
    const mine = ++generation.current
    setState({ kind: 'loading', query })
    try {
      const results = await lookup(query)
      if (mine !== generation.current) return // cancelled or replaced by a newer search
      if (results.length === 0) setState({ kind: 'none', query })
      else if (results.length === 1) setState({ kind: 'review', query, results, result: results[0] })
      else setState({ kind: 'choose', query, results })
    } catch (error) {
      if (mine === generation.current) setState({ kind: 'error', query, error })
    }
  }
  const reset = () => {
    generation.current++
    setState({ kind: 'idle' })
  }
  return { state, setState, start, reset }
}

export type OnlineLookup = ReturnType<typeof useOnlineLookup>

