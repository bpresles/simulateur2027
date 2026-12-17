// Tests de référence (golden master) de l'extraction de l'incertitude du choix depuis les rapports PDF :
// résultats (saisie extraite ou raison du refus) sur les rapports figés de `src/infra/sources/__fixtures__/`.
import elabeReport from '../../infra/sources/__fixtures__/elabe-20261212.json'
import ifop123014 from '../../infra/sources/__fixtures__/ifop-123014.json'
import ifop123025 from '../../infra/sources/__fixtures__/ifop-123025.json'
import {
  EXTRACTORS,
  extractElabe,
  extractIfop,
  extractorFor,
  findReportLinks,
  htmlToText,
} from '../../infra/sources/reports'
import type { ExtractInput } from '../../domain/choiceUncertainty/extraction'
import { serialize } from './serialize'

const candidates = [
  ['melenchon', 'Jean-Luc Mélenchon'],
  ['roussel', 'Fabien Roussel'],
  ['glucksmann', 'Raphaël Glucksmann'],
  ['attal', 'Gabriel Attal'],
  ['philippe', 'Édouard Philippe'],
  ['villepin', 'Dominique de Villepin'],
  ['retailleau', 'Bruno Retailleau'],
  ['lisnard', 'David Lisnard'],
  ['dupont-aignan', 'Nicolas Dupont-Aignan'],
  ['lepen', 'Marine Le Pen'],
  ['zemmour', 'Éric Zemmour'],
  ['polony', 'Natacha Polony'],
  ['riner', 'Teddy Riner'],
].map(([id, name]) => ({ id: id!, name: name! }))

const SYNTHESIS =
  'Au total, 42 % des personnes ayant déclaré une intention de vote affirment qu’elles pourraient changer d’avis.'

const ifopInput = (over: Partial<ExtractInput> = {}): ExtractInput => ({
  poll: { institute: 'Ifop-Fiducial', fieldwork: { start: '2026-12-14', end: '2026-12-16' } },
  pages: ifop123025.pages,
  pdfUrl: 'https://www.ifopgroup.com/wp-content/uploads/2026/12/123025-resultats-ensemble.pdf',
  candidates,
  ...over,
})

const elabeInput = (over: Partial<ExtractInput> = {}): ExtractInput => ({
  poll: { institute: 'Elabe', fieldwork: { start: '2026-12-10', end: '2026-12-11' } },
  pages: elabeReport.pages,
  pdfUrl: 'https://elabe.fr/fichier-pdf/13479-rapport/',
  candidates,
  synthesisText: SYNTHESIS,
  ...over,
})

const snapshot = (value: unknown, name: string) =>
  expect(serialize(value)).toMatchFileSnapshot(`./__snapshots__/extract/${name}.json`)

describe('extraction de l’incertitude du choix : résultats de référence', () => {
  it('Ifop-Fiducial : rapports 123025 (14-16/12) et 123014 (7-9/12)', async () => {
    await snapshot(
      {
        '123025': extractIfop(ifopInput()),
        '123014': extractIfop(
          ifopInput({ poll: { institute: 'Ifop', fieldwork: { start: '2026-12-07', end: '2026-12-09' } }, pages: ifop123014.pages }),
        ),
      },
      'ifop',
    )
  })

  it('Ifop-Fiducial : refus (dates, question, somme, total, nom inconnu, colonnes inversées)', async () => {
    const replaceIn = (pages: readonly string[], from: string | RegExp, to: string) => pages.map((p) => p.replace(from, to))
    await snapshot(
      {
        otherDates: extractIfop(ifopInput({ poll: { institute: 'Ifop-Fiducial', fieldwork: { start: '2026-12-07', end: '2026-12-09' } } })),
        noQuestion: extractIfop(ifopInput({ pages: replaceIn(ifop123025.pages, /sûr\(e\) de votre choix/g, 'confiant(e) dans votre choix') })),
        rowNot100: extractIfop(ifopInput({ pages: replaceIn(ifop123025.pages, /(Jean-Luc Mélenchon \.+\s+79\s+)21/, '$122') })),
        noTotal: extractIfop(ifopInput({ pages: replaceIn(ifop123025.pages, /Ensemble des électeurs(\s+)\./, 'Autre ligne$1.') })),
        badTotal: extractIfop(ifopInput({ pages: replaceIn(ifop123025.pages, /(Ensemble des électeurs\s+\.+\s+70\s+)30/, '$131') })),
        unknownName: extractIfop(ifopInput({ pages: replaceIn(ifop123025.pages, 'Teddy Riner', 'Inconnu Nouveau') })),
        swappedColumns: extractIfop(
          ifopInput({
            pages: replaceIn(ifop123025.pages, /Vous êtes sûr\(e\) de(\s+)Vous pouvez encore/, 'Vous pouvez encore$1Vous êtes sûr(e) de'),
          }),
        ),
        otherMonths: extractIfop(
          ifopInput({
            pages: replaceIn(ifop123025.pages, 'du 14 au 16 décembre 2026', 'du 30 novembre au 2 décembre 2026'),
            poll: { institute: 'Ifop-Fiducial', fieldwork: { start: '2026-11-30', end: '2026-12-02' } },
          }),
        ),
      },
      'ifop-refus',
    )
  })

  it('Elabe : rapport 10-11/12 et refus', async () => {
    const replaceIn = (from: string | RegExp, to: string) => elabeReport.pages.map((p) => p.replace(from, to))
    await snapshot(
      {
        report: extractElabe(elabeInput()),
        noSynthesis: extractElabe(elabeInput({ synthesisText: undefined })),
        wrongSynthesis: extractElabe(elabeInput({ synthesisText: SYNTHESIS.replace('42', '37') })),
        swappedColumns: extractElabe(
          elabeInput({ pages: replaceIn(/Je suis sûr\(e\)(\s+)Je pourrais changer d’avis/, 'Je pourrais changer d’avis$1Je suis sûr(e)') }),
        ),
        otherDates: extractElabe(elabeInput({ poll: { institute: 'Elabe', fieldwork: { start: '2026-11-10', end: '2026-11-11' } } })),
        noQuestion: extractElabe(elabeInput({ pages: replaceIn('sûr(e) de votre choix', 'confiant(e) dans votre choix') })),
        rowNot100: extractElabe(elabeInput({ pages: replaceIn(/(Marine LE PEN\s+85\s+)15/, '$116') })),
        unknownName: extractElabe(elabeInput({ pages: replaceIn('Éric ZEMMOUR', 'Zoé INCONNUE') })),
      },
      'elabe',
    )
  })

  it('registre des extracteurs, recherche des rapports et lecture du HTML', async () => {
    const html = `
      <a href="/wp-content/uploads/2026/12/123025-resultats-ensemble.pdf">Rapport</a>
      <a href="https://elabe.fr/fichier-pdf/13479-rapport/">Télécharger le rapport</a>
      <a href="https://www.commission-des-sondages.fr/files/notices/2026/decembre/10430-notice.pdf">Notice</a>
      <a href='https://example.org/a.pdf?x=1&amp;y=2#p3'>A</a>
      <a href="/wp-content/uploads/2026/12/123025-resultats-ensemble.pdf">Rapport (bis)</a>
      <a href="/page">Page</a><a href="mailto:a@b.fr">Mail</a>`
    const page =
      '<script>var a = 1</script><p><strong>42&nbsp;%</strong> des personnes ayant déclaré une intention de vote affirment qu&rsquo;elles pourraient changer d&#8217;avis</p>'
    await snapshot(
      {
        institutes: Object.keys(EXTRACTORS),
        ifop: extractorFor('IFOP') === extractIfop,
        elabe: extractorFor('Elabe') === extractElabe,
        odoxa: extractorFor('Odoxa') === undefined,
        links: findReportLinks(html, 'https://www.ifopgroup.com/article/x/'),
        text: htmlToText(page),
        elabeFromHtml: extractElabe(elabeInput({ synthesisText: htmlToText(page) })),
      },
      'registre-liens-html',
    )
  })
})
