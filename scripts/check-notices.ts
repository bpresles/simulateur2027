// Outil local d'aide à la saisie (hors CI) : liste les duels de 2nd tour sans `noIntention`,
// associe directement l'URL de la notice Commission des sondages correspondante et vérifie la fraîcheur
// de `src/data/transfers-2027-declared.json`.
// Usage : bun run check-notices [--offline]
import { CheckNotices } from '../src/application/notices/CheckNotices'
import { createJsonDataFiles } from '../src/infra/node/data/jsonDataFiles'
import { createHttp } from '../src/infra/node/http/fetchText'
import { createNoticeIndexSource } from '../src/infra/node/sources/noticeIndexSource'

const USER_AGENT = 'simulateur2027-check-notices (+https://github.com/bpresles/simulateur2027)'
const offline = process.argv.includes('--offline')
const today = new Date().toISOString().slice(0, 10)

const checkNotices = new CheckNotices({
  store: createJsonDataFiles(),
  notices: createNoticeIndexSource({ http: createHttp({ userAgent: USER_AGENT }) }),
})
const report = await checkNotices.execute({ today, offline })
for (const warning of report.warnings) console.warn(warning)

console.log(`=== Contrôle des notices de 2nd tour (${today}) ===`)
const { secondRound, declaredTransfers, firstRound } = report
console.log(`Duels suivis : ${secondRound.followed} · avec noIntention : ${secondRound.withNoIntention} · manquants : ${secondRound.missing}\n`)

if (secondRound.missing === 0) {
  console.log('Tous les duels de 2nd tour disposent d’une part « sans intention de vote » renseignée.')
} else {
  for (const { institute, end, url, duels } of secondRound.missingWaves) {
    const pairs = duels.map((d) => Object.keys(d.scores).join('–')).join(', ')
    const isNotice = /commission-des-sondages\.fr/.test(url)
    console.log(`• ${institute} (${end}) — ${duels.length} duel${duels.length > 1 ? 's' : ''} : ${pairs}`)
    console.log(`  ${isNotice ? 'Notice officielle' : 'Source'} : ${url}`)
  }
  console.log('\nModèle JSON à ajouter sur chaque duel dans src/data/polls-2027.json :')
  console.log(
    JSON.stringify(
      {
        noIntention: {
          share: 0,
          base: 'inscrits',
          undecided: 0,
          source: { label: 'Notice (Commission des sondages)', url: 'https://www.commission-des-sondages.fr/...' },
        },
      },
      null,
      2,
    ),
  )
}

console.log('\n=== Fraîcheur des reports déclarés 2027 ===')
if (!declaredTransfers) {
  console.log('Aucune date `updatedAt` dans src/data/transfers-2027-declared.json.')
} else {
  const { updatedAt, ageDays, stale } = declaredTransfers
  console.log(
    `Dernière mise à jour : ${updatedAt} (il y a ${ageDays} jours)${stale ? ' — > 45 j : vérifier si de nouvelles matrices ont été publiées.' : ' — à jour.'}`,
  )
}

console.log('\n=== Incertitude du choix au 1er tour (src/data/choice-uncertainty-2027.json) ===')
console.log(
  `Sondages 1er tour suivis : ${firstRound.followed} · avec saisie : ${firstRound.withUncertainty} · sans : ${firstRound.withoutUncertainty.length}`,
)
for (const { poll: p, link } of firstRound.withoutUncertainty) {
  console.log(`• ${p.institute} (${p.fieldwork.end})${link ? ` — ${link.label} : ${link.url}` : ''}`)
}
