import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const DIST = join(ROOT, 'dist')
const ASSETS = join(DIST, 'assets')
const INITIAL_CHUNK_MAX_BYTES = 500_000

// Empreintes propres aux JSON historiques. Elles distinguent les données du simple code de validation,
// dont certaines fonctions restent dans le chunk initial pour le RMSE et les contrôles du simulateur.
const HISTORICAL_DATA_MARKERS = [
  'Dernier sondage publié par chaque institut avant le 1er tour du 22/04/2012',
  'Sondages de 1er tour de la campagne 2017 (septembre 2016 à avril 2017)',
  'Sondages de 1er tour de la campagne 2022 (septembre 2021 à avril 2022)',
  'Matrices brutes de reports de voix publiées pour les seconds tours présidentiels 2017 et 2022',
  'minimum du CRPS (premier amendement du 23/11/2026, abandonné)',
  '2017_leg2024_loo',
  'Variante de sensibilité documentée, sans changement des poids actifs.',
]

if (!existsSync(ASSETS)) throw new Error('dist/assets est absent : lancez bun run build avant bun run check:bundle')

const files = readdirSync(ASSETS)
const initialFiles = files.filter((file) => /^index-.*\.js$/.test(file))
const validationFiles = files.filter((file) => /^webValidation-.*\.js$/.test(file))
assert.equal(initialFiles.length, 1, 'Le build doit produire exactement un chunk initial index-*.js')
assert.equal(validationFiles.length, 1, 'Le build doit produire exactement un chunk lazy webValidation-*.js')

const initial = readFileSync(join(ASSETS, initialFiles[0]!))
const validation = readFileSync(join(ASSETS, validationFiles[0]!))
const validationText = validation.toString('utf8')
assert.ok(
  initial.byteLength <= INITIAL_CHUNK_MAX_BYTES,
  `Chunk initial trop lourd : ${initial.byteLength} octets > ${INITIAL_CHUNK_MAX_BYTES}`,
)

// Script d'entrée et modulepreload : tout chunk chargé dès l'ouverture de `/` doit être scruté,
// pas seulement index-*.js (une bibliothèque ou un chunk partagé pourrait sinon masquer une fuite).
const html = readFileSync(join(DIST, 'index.html'), 'utf8')
const entryReferences = Array.from(html.matchAll(/<(?:script|link)\b[^>]*>/g), ([tag]) =>
  tag.match(/\b(?:src|href)="([^"]+\.js)"/)?.[1],
).filter((reference): reference is string => reference !== undefined)
const initialReference = `/assets/${initialFiles[0]!}`
assert.ok(entryReferences.includes(initialReference), `Chunk initial absent du HTML : ${initialReference}`)

const entryChunks = [...new Set(entryReferences)].map((reference) => {
  assert.ok(reference.startsWith('/assets/'), `Référence de chunk inattendue dans index.html : ${reference}`)
  return { reference, text: readFileSync(join(DIST, reference.slice(1)), 'utf8') }
})

for (const marker of HISTORICAL_DATA_MARKERS) {
  for (const chunk of entryChunks) {
    assert.ok(!chunk.text.includes(marker), `Donnée historique présente dans ${chunk.reference} : ${marker}`)
  }
  assert.ok(validationText.includes(marker), `Donnée historique absente du chunk lazy : ${marker}`)
}

console.log(
  `Bundle initial : ${(initial.byteLength / 1000).toFixed(2)} kB ` +
    `(${(gzipSync(initial).byteLength / 1000).toFixed(2)} kB gzip), limite ${INITIAL_CHUNK_MAX_BYTES / 1000} kB.`,
)
console.log(`Chunk lazy de validation : ${(validation.byteLength / 1000).toFixed(2)} kB.`)
console.log(
  `${HISTORICAL_DATA_MARKERS.length} empreintes historiques absentes des ${entryChunks.length} chunks d'entrée ` +
    'et présentes dans le chunk lazy.',
)
