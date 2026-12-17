import choiceUncertainty from '../../data/choice-uncertainty-2027.json'
import { extractElabe, extractIfop, extractorFor, findReportLinks, htmlToText } from './reports'
import type { ExtractInput } from '../../domain/choiceUncertainty/extraction'
import elabeReport from './__fixtures__/elabe-20261212.json'
import ifop123014 from './__fixtures__/ifop-123014.json'
import ifop123025 from './__fixtures__/ifop-123025.json'

// Candidats de polls-2027.json lus dans les rapports (liste figée : le test ne dépend pas des données du jour).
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

const reason = (r: ReturnType<typeof extractIfop>) => (r.ok ? '' : r.reason)
const entryOf = (institute: string, fieldworkEnd: string) =>
  choiceUncertainty.entries.find((e) => e.institute === institute && e.fieldworkEnd === fieldworkEnd)!

describe('extraction de l’incertitude du choix : Ifop-Fiducial', () => {
  it('redonne la saisie vérifiée à la main (vague 9, 14-16/12)', () => {
    const r = extractIfop(ifopInput())
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const expected = entryOf('Ifop-Fiducial', '2026-12-16')
    expect(r.entry.overall).toBe(expected.overall)
    expect(r.entry.byCandidate).toEqual(expected.byCandidate)
    expect(Object.keys(r.entry.byCandidate)).toHaveLength(13)
    expect(r.entry.institute).toBe('Ifop-Fiducial')
    expect(r.entry.fieldworkEnd).toBe('2026-12-16')
    expect(r.entry.source).toEqual({
      label: 'Rapport Ifop-Fiducial (p. 8)',
      url: 'https://www.ifopgroup.com/wp-content/uploads/2026/12/123025-resultats-ensemble.pdf',
    })
    expect(r.entry.note).toBe(
      'Base : électeurs ayant exprimé l’intention de voter pour un candidat (hypothèse offre élargie). Extrait automatiquement du rapport.',
    )
  })

  it('lit la vague précédente (7-9/12), « Edouard » sans accent', () => {
    const r = extractIfop(ifopInput({ poll: { institute: 'Ifop', fieldwork: { start: '2026-12-07', end: '2026-12-09' } }, pages: ifop123014.pages }))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.entry.overall).toBe(30)
    expect(r.entry.byCandidate.philippe).toBe(56)
    expect(Object.keys(r.entry.byCandidate)).toHaveLength(11)
    expect(r.entry.source.label).toBe('Rapport Ifop-Fiducial (p. 9)')
    expect(r.entry.note).toContain('quatre candidats de la droite et du centre')
  })

  it('échoue si les dates du rapport diffèrent de celles du sondage', () => {
    const r = extractIfop(ifopInput({ poll: { institute: 'Ifop-Fiducial', fieldwork: { start: '2026-12-07', end: '2026-12-09' } } }))
    expect(reason(r)).toContain('différentes')
  })

  it('échoue si la question est absente', () => {
    const pages = ifop123025.pages.map((p) => p.replace(/sûr\(e\) de votre choix/g, 'confiant(e) dans votre choix'))
    expect(reason(extractIfop(ifopInput({ pages })))).toContain('question')
  })

  it('échoue si une ligne ne fait pas 100', () => {
    const pages = ifop123025.pages.map((p) => p.replace(/(Jean-Luc Mélenchon \.+\s+79\s+)21/, '$122'))
    expect(reason(extractIfop(ifopInput({ pages })))).toContain('≠ 100')
  })

  it('échoue si le total est absent ou incohérent', () => {
    const noTotal = ifop123025.pages.map((p) => p.replace(/Ensemble des électeurs(\s+)\./, 'Autre ligne$1.'))
    expect(reason(extractIfop(ifopInput({ pages: noTotal })))).toContain('Ensemble des électeurs')
    const bad = ifop123025.pages.map((p) => p.replace(/(Ensemble des électeurs\s+\.+\s+70\s+)30/, '$131'))
    expect(reason(extractIfop(ifopInput({ pages: bad })))).toContain('≠ 100')
  })

  it('échoue sur un nom inconnu, sans l’ignorer', () => {
    const pages = ifop123025.pages.map((p) => p.replace('Teddy Riner', 'Inconnu Nouveau'))
    expect(reason(extractIfop(ifopInput({ pages })))).toContain('candidat inconnu : « Inconnu Nouveau »')
  })

  it('échoue sous 5 candidats', () => {
    const keep = ['Mélenchon', 'Roussel', 'Glucksmann', 'Attal']
    const pages = ifop123025.pages.map((p) =>
      p.split('\n').filter((l) => !/\.{2,}\s+\d+\s+\d+\s+100/.test(l) || /Ensemble/.test(l) || keep.some((k) => l.includes(k))).join('\n'),
    )
    expect(reason(extractIfop(ifopInput({ pages })))).toContain('moins de 5')
  })

  it('échoue si les colonnes « sûr » et « changer d’avis » sont inversées', () => {
    const pages = ifop123025.pages.map((p) =>
      p.replace(/Vous êtes sûr\(e\) de(\s+)Vous pouvez encore/, 'Vous pouvez encore$1Vous êtes sûr(e) de'),
    )
    expect(reason(extractIfop(ifopInput({ pages })))).toContain('ordre inattendu')
  })

  it('accepte « du 30 novembre au 2 décembre 2026 »', () => {
    const pages = ifop123025.pages.map((p) => p.replace('du 14 au 16 décembre 2026', 'du 30 novembre au 2 décembre 2026'))
    const poll = { institute: 'Ifop-Fiducial', fieldwork: { start: '2026-11-30', end: '2026-12-02' } }
    expect(extractIfop(ifopInput({ pages, poll })).ok).toBe(true)
  })
})

describe('extraction de l’incertitude du choix : Elabe', () => {
  it('redonne la saisie vérifiée à la main (10-11/12), complément de « sûr »', () => {
    const r = extractElabe(elabeInput())
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const expected = entryOf('Elabe', '2026-12-11')
    expect(r.entry.overall).toBe(42)
    expect(r.entry.overall).toBe(expected.overall)
    expect(r.entry.byCandidate).toEqual(expected.byCandidate)
    expect(Object.keys(r.entry.byCandidate)).toHaveLength(8)
    expect(r.entry.source.label).toBe('Rapport Elabe (slide 10)')
    expect(r.entry.note).toBe(
      'Base : en % des intentions de vote (probabilité d’aller voter notes 8 à 10), configuration 1. Extrait automatiquement du rapport.',
    )
  })

  it('échoue sans la phrase de synthèse quand le total est ambigu', () => {
    expect(reason(extractElabe(elabeInput({ synthesisText: undefined })))).toContain('synthèse')
    expect(reason(extractElabe(elabeInput({ synthesisText: 'rien' })))).toContain('synthèse')
  })

  it('échoue si le total de la synthèse n’est pas celui de la diapositive', () => {
    const synthesisText = SYNTHESIS.replace('42', '37')
    expect(reason(extractElabe(elabeInput({ synthesisText })))).toContain('absent de la diapositive')
  })

  it('échoue si les colonnes « sûr » et « changer d’avis » sont inversées', () => {
    const pages = elabeReport.pages.map((p) =>
      p.replace(/Je suis sûr\(e\)(\s+)Je pourrais changer d’avis/, 'Je pourrais changer d’avis$1Je suis sûr(e)'),
    )
    expect(reason(extractElabe(elabeInput({ pages })))).toContain('ordre inattendu')
  })

  it('échoue si les dates diffèrent, la question manque, une ligne ≠ 100 ou un nom est inconnu', () => {
    const other = { institute: 'Elabe', fieldwork: { start: '2026-11-10', end: '2026-11-11' } }
    expect(reason(extractElabe(elabeInput({ poll: other })))).toContain('différentes')
    const noQuestion = elabeReport.pages.map((p) => p.replace('sûr(e) de votre choix', 'confiant(e) dans votre choix'))
    expect(reason(extractElabe(elabeInput({ pages: noQuestion })))).toContain('question')
    const bad = elabeReport.pages.map((p) => p.replace(/(Marine LE PEN\s+85\s+)15/, '$116'))
    expect(reason(extractElabe(elabeInput({ pages: bad })))).toContain('≠ 100')
    const unknown = elabeReport.pages.map((p) => p.replace('Éric ZEMMOUR', 'Zoé INCONNUE'))
    expect(reason(extractElabe(elabeInput({ pages: unknown })))).toContain('candidat inconnu')
  })
})

describe('registre des extracteurs', () => {
  it('range un extracteur par institut canonique', () => {
    expect(extractorFor('IFOP')).toBe(extractIfop)
    expect(extractorFor('Elabe')).toBe(extractElabe)
    expect(extractorFor('Odoxa')).toBeUndefined()
  })
})

describe('recherche des rapports', () => {
  it('trouve les PDF et les fichiers Elabe sans extension, hors notices, sans doublon', () => {
    const html = `
      <a href="/wp-content/uploads/2026/12/123025-resultats-ensemble.pdf">Rapport</a>
      <a href="https://elabe.fr/fichier-pdf/13479-rapport/">Télécharger le rapport</a>
      <a href="https://www.commission-des-sondages.fr/files/notices/2026/decembre/10430-notice.pdf">Notice</a>
      <a href='https://example.org/a.pdf?x=1&amp;y=2#p3'>A</a>
      <a href="/wp-content/uploads/2026/12/123025-resultats-ensemble.pdf">Rapport (bis)</a>
      <a href="/page">Page</a><a href="mailto:a@b.fr">Mail</a>`
    expect(findReportLinks(html, 'https://www.ifopgroup.com/article/x/')).toEqual([
      'https://www.ifopgroup.com/wp-content/uploads/2026/12/123025-resultats-ensemble.pdf',
      'https://elabe.fr/fichier-pdf/13479-rapport/',
      'https://example.org/a.pdf?x=1&y=2',
    ])
  })

  it('lit la phrase de synthèse dans une page HTML (entités, espaces insécables)', () => {
    const text = htmlToText(
      '<script>var a = 1</script><p><strong>42&nbsp;%</strong> des personnes ayant déclaré une intention de vote affirment qu&rsquo;elles pourraient changer d&#8217;avis</p>',
    )
    const r = extractElabe(elabeInput({ synthesisText: text }))
    expect(r.ok && r.entry.overall).toBe(42)
  })
})
