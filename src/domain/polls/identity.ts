// Identité des instituts et des candidats : noms harmonisés, associations aux identifiants du simulateur.
import type { Candidate, OtherCandidate } from '../shared/types'

const INSTITUTES: [RegExp, string][] = [
  [/ifop/i, 'Ifop-Fiducial'],
  [/harris|toluna/i, 'Harris Interactive (Toluna)'],
  [/ipsos|bva/i, 'Ipsos BVA'],
  [/elabe/i, 'Elabe'],
  [/odoxa/i, 'Odoxa'],
  [/opini?on\s*way/i, 'OpinionWay'],
  [/yougov/i, 'YouGov'],
  [/cluster\s*17/i, 'Cluster17'],
  [/verian|kantar/i, 'Verian'],
  [/\bcsa\b/i, 'CSA'],
  [/viavoice/i, 'Viavoice'],
]

/** Nom harmonisé d'un institut connu, repéré dans un texte. */
export function knownInstitute(text: string): string | undefined {
  return INSTITUTES.find(([re]) => re.test(text))?.[1]
}

/** Nom d'institut harmonisé, pour regrouper les appellations différentes d'un même institut. */
export function canonicalInstitute(name: string): string {
  return knownInstitute(name) ?? name.trim()
}

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

const slugify = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

/**
 * Associe les noms de la source aux identifiants du simulateur. Un candidat inconnu est ajouté aux
 * candidats non simulés (il est retiré des hypothèses lors de la moyenne, comme Hollande ou Bayrou).
 */
export class CandidateResolver {
  private readonly byKey = new Map<string, string>()
  readonly others: OtherCandidate[]

  constructor(candidates: Candidate[], others: OtherCandidate[]) {
    this.others = [...others]
    for (const c of candidates) [c.id, c.name, c.shortName].forEach((k) => this.byKey.set(fold(k), c.id))
    for (const c of others) [c.id, c.name].forEach((k) => this.byKey.set(fold(k), c.id))
  }

  resolve(keys: string[], name: string, newId: string): string {
    for (const k of keys) {
      const id = this.byKey.get(fold(k))
      if (id) return id
    }
    const id = slugify(newId)
    this.others.push({ id, name })
    ;[id, name, ...keys].forEach((k) => this.byKey.set(fold(k), id))
    return id
  }
}

export const pollId = (institute: string, end: string) => `${slugify(institute)}-${end.replaceAll('-', '')}`

/** Nom de famille (nom court par défaut) : « Christine Lagarde » → « Lagarde ». */
export const surname = (name: string) => name.split(' ').slice(1).join(' ') || name
