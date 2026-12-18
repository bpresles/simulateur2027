import { describe, expect, it } from 'vitest'
import type { ProvenanceId } from '../domain/shared/types'
import { provenanceClass } from './provenance'

describe('provenanceClass', () => {
  it.each([
    ['derive', 'prov-derive'],
    ['transpose', 'prov-transpose'],
    ['declare2027', 'prov-reels'],
    ['camp', 'prov-camp'],
    ['hypothese', 'prov-hypothese px-1'],
    ['autre', ''],
  ])('%s -> « %s »', (id, expected) => {
    expect(provenanceClass(id as ProvenanceId)).toBe(expected)
  })
})
