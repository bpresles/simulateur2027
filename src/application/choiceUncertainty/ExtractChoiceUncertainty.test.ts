import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExtractResult, Extractor, KnownCandidate } from '../../domain/choiceUncertainty/extraction'
import type { ChoiceUncertaintyEntry, Poll } from '../../domain/shared/types'
import { opaque } from '../../test/mocks/opaque'
import { ExtractChoiceUncertainty } from './ExtractChoiceUncertainty'
import type { PdfTextReader, ReportFetcher, ReportReader } from './ports'

vi.mock('../../domain/choiceUncertainty/extraction', () => ({
  MAX_REPORT_LINKS: 2,
  waveLabel: (p: { institute: string }) => `vague ${p.institute}`,
}))
vi.mock('../../domain/polls/identity', () => ({ canonicalInstitute: (s: string) => s.toUpperCase() }))
vi.mock('../../domain/sync/sourceCatalog', () => ({
  FEEDS: { wikipedia: { page: 'https://wiki' } },
  INDEX_PAGES: { IFOP: ['https://index-ifop'] },
}))

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 1, 2])
const wave = (institute: string, sources: { url: string; kind?: string }[]) =>
  ({ institute, sources }) as unknown as Poll
const entry = opaque<ChoiceUncertaintyEntry>('entry')
const candidates: KnownCandidate[] = [{ id: 'a', name: 'A' }]

describe('ExtractChoiceUncertainty', () => {
  let reports: ReportFetcher
  let pdf: PdfTextReader
  let reader: ReportReader
  let extract: Extractor
  let useCase: ExtractChoiceUncertainty

  beforeEach(() => {
    extract = vi.fn<Extractor>(() => ({ ok: true, entry }))
    reports = { html: vi.fn(async () => '<html/>'), pdf: vi.fn(async () => PDF) }
    pdf = { isAvailable: vi.fn(async () => true), pages: vi.fn(async () => ['page 1']) }
    reader = {
      extractorFor: vi.fn(() => extract),
      htmlToText: vi.fn(() => 'texte de la synthèse'),
      findReportLinks: vi.fn(() => ['https://r/1.pdf']),
    }
    useCase = new ExtractChoiceUncertainty({ reports, pdf, reader })
  })

  it('sans vague : ne contacte rien', async () => {
    await expect(useCase.execute({ waves: [], candidates })).resolves.toEqual({ entries: [], warnings: [] })
    expect(pdf.isAvailable).not.toHaveBeenCalled()
    expect(reports.html).not.toHaveBeenCalled()
  })

  it('Ghostscript absent : un avertissement par vague, sans téléchargement', async () => {
    vi.mocked(pdf.isAvailable).mockResolvedValue(false)

    const outcome = await useCase.execute({ waves: [wave('Ifop', []), wave('Elabe', [])], candidates })

    expect(outcome).toEqual({
      entries: [],
      warnings: [
        { institute: 'IFOP', label: 'vague Ifop', reason: 'Ghostscript (gs) introuvable' },
        { institute: 'ELABE', label: 'vague Elabe', reason: 'Ghostscript (gs) introuvable' },
      ],
    })
    expect(reports.html).not.toHaveBeenCalled()
  })

  it('extrait la saisie : pages sans doublon ni PDF ni Wikipedia, texte de la synthèse transmis', async () => {
    const p = wave('Ifop', [
      { url: 'https://s/synthese', kind: 'synthese' },
      { url: 'https://s/synthese', kind: 'notice' },
      { url: 'https://wiki' },
      { url: 'https://s/rapport.pdf?x=1' },
    ])

    const outcome = await useCase.execute({ waves: [p], candidates })

    expect(outcome).toEqual({ entries: [entry], warnings: [] })
    expect(reports.html).toHaveBeenCalledTimes(2)
    expect(reports.html).toHaveBeenNthCalledWith(1, 'https://s/synthese')
    expect(reports.html).toHaveBeenNthCalledWith(2, 'https://index-ifop')
    expect(reader.htmlToText).toHaveBeenCalledTimes(1)
    expect(reader.findReportLinks).toHaveBeenCalledWith('<html/>', 'https://s/synthese')
    expect(reports.pdf).toHaveBeenCalledTimes(1)
    expect(reports.pdf).toHaveBeenCalledWith('https://r/1.pdf')
    expect(pdf.pages).toHaveBeenCalledWith(PDF)
    expect(extract).toHaveBeenCalledWith({
      poll: p,
      pages: ['page 1'],
      pdfUrl: 'https://r/1.pdf',
      candidates,
      synthesisText: 'texte de la synthèse',
    })
  })

  it('page illisible et aucun rapport : la raison cite la page', async () => {
    vi.mocked(reports.html).mockRejectedValue(new Error('HTTP 404'))
    vi.mocked(reader.findReportLinks).mockReturnValue([])

    const outcome = await useCase.execute({ waves: [wave('Elabe', [{ url: 'https://s/a' }])], candidates })

    expect(outcome.warnings).toEqual([
      { institute: 'ELABE', label: 'vague Elabe', reason: 'aucun rapport PDF trouvé (https://s/a : HTTP 404)' },
    ])
    expect(reports.pdf).not.toHaveBeenCalled()
  })

  it('aucun rapport sans échec de page : raison sans détail', async () => {
    vi.mocked(reader.findReportLinks).mockReturnValue([])

    const outcome = await useCase.execute({ waves: [wave('Elabe', [{ url: 'https://s/a' }])], candidates })

    expect(outcome.warnings[0]!.reason).toBe('aucun rapport PDF trouvé')
  })

  it('liens en doublon ou en excès : dédoublonnés et limités à MAX_REPORT_LINKS', async () => {
    vi.mocked(reader.findReportLinks).mockReturnValue(['https://r/1.pdf', 'https://r/1.pdf', 'https://r/2.pdf', 'https://r/3.pdf'])
    vi.mocked(extract).mockReturnValue({ ok: false, reason: 'format inconnu' })

    const outcome = await useCase.execute({ waves: [wave('Elabe', [{ url: 'https://s/a' }])], candidates })

    expect(reports.pdf).toHaveBeenCalledTimes(2)
    expect(outcome.warnings[0]!.reason).toBe('https://r/1.pdf : format inconnu ; https://r/2.pdf : format inconnu')
  })

  it.each([
    ['PDF trop volumineux', { length: 40 * 1024 * 1024 + 1, slice: () => PDF } as unknown as Uint8Array],
    ['ce n’est pas un PDF', new Uint8Array([1, 2, 3, 4, 5])],
  ])('rapport refusé (%s) : essaie le suivant', async (_reason, first) => {
    vi.mocked(reader.findReportLinks).mockReturnValue(['https://r/1.pdf', 'https://r/2.pdf'])
    vi.mocked(reports.pdf).mockResolvedValueOnce(first).mockResolvedValueOnce(PDF)

    const outcome = await useCase.execute({ waves: [wave('Elabe', [{ url: 'https://s/a' }])], candidates })

    expect(outcome).toEqual({ entries: [entry], warnings: [] })
    expect(reports.pdf).toHaveBeenCalledTimes(2)
    expect(pdf.pages).toHaveBeenCalledTimes(1)
  })

  it('échec de téléchargement, puis de lecture : toutes les raisons sont consignées', async () => {
    vi.mocked(reader.findReportLinks).mockReturnValue(['https://r/1.pdf', 'https://r/2.pdf'])
    vi.mocked(reports.pdf).mockRejectedValueOnce(new Error('HTTP 500')).mockRejectedValueOnce('panne')

    const outcome = await useCase.execute({ waves: [wave('Elabe', [{ url: 'https://s/a' }])], candidates })

    expect(outcome.warnings[0]!.reason).toBe('https://r/1.pdf : HTTP 500 ; https://r/2.pdf : panne')
  })

  it('erreur inattendue sur une vague : avertissement, et la vague suivante est traitée', async () => {
    vi.mocked(reader.extractorFor).mockImplementationOnce(() => {
      throw new Error('extracteur absent')
    })

    const outcome = await useCase.execute({
      waves: [wave('Ifop', [{ url: 'https://s/a' }]), wave('Elabe', [{ url: 'https://s/a' }])],
      candidates,
    })

    expect(outcome.warnings).toEqual([{ institute: 'IFOP', label: 'vague Ifop', reason: 'extracteur absent' }])
    expect(outcome.entries).toEqual([entry])
  })

  it('extraction refusée par l\'extracteur : la raison est reprise', async () => {
    vi.mocked(extract).mockReturnValue({ ok: false, reason: 'tableau absent' } satisfies ExtractResult)

    const outcome = await useCase.execute({ waves: [wave('Elabe', [{ url: 'https://s/a' }])], candidates })

    expect(outcome.warnings[0]!.reason).toBe('https://r/1.pdf : tableau absent')
  })
})
