import type { Bloc } from '../shared/types'

const LEFT_IDS = new Set([
  'arthaud',
  'poutou',
  'roussel',
  'melenchon',
  'hamon',
  'hidalgo',
  'jadot',
  'montebourg',
  'taubira',
  'valls',
  'duflot',
  'hollande',
  'peillon',
  'pinel',
  'joly',
])
const RIGHT_IDS = new Set(['fillon', 'pecresse', 'lassalle', 'bertrand', 'juppe', 'sarkozy'])
const ED_IDS = new Set(['lepen', 'zemmour', 'dupont-aignan', 'asselineau', 'philippot'])

/** Bloc historique utilisé par les audits, y compris pour les candidats absents de l'offre 2027.
 * Les trois ensembles sont disjoints : l'ordre des tests ne change pas le résultat. */
export function historicalBloc(id: string): Bloc {
  if (LEFT_IDS.has(id)) return 'gauche'
  if (ED_IDS.has(id)) return 'extreme_droite'
  if (RIGHT_IDS.has(id)) return 'droite'
  return 'centre'
}
