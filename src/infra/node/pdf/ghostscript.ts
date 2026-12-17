// Texte des pages d'un PDF par Ghostscript (une sortie par page).
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { PdfTextReader } from '../../../application/choiceUncertainty/ports'

const run = promisify(execFile)

const hasGhostscript = async (): Promise<boolean> => {
  try {
    await run('gs', ['--version'], { timeout: 10_000 })
    return true
  } catch {
    return false
  }
}

/** Texte de chaque page d'un PDF, par Ghostscript (une sortie par page). */
async function pdfPages(pdf: Uint8Array): Promise<string[]> {
  const dir = await mkdtemp(join(tmpdir(), 'sync-polls-pdf-'))
  try {
    await writeFile(join(dir, 'in.pdf'), pdf)
    try {
      await run(
        'gs',
        ['-q', '-dNOPAUSE', '-dBATCH', '-dSAFER', '-sDEVICE=txtwrite', `-sOutputFile=${join(dir, 'page-%d.txt')}`, join(dir, 'in.pdf')],
        { timeout: 90_000 },
      )
    } catch {
      throw new Error('Ghostscript a échoué sur le PDF')
    }
    const files = (await readdir(dir))
      .map((f) => f.match(/^page-(\d+)\.txt$/))
      .filter((m): m is RegExpMatchArray => Boolean(m))
      .map((m) => ({ n: Number(m[1]), name: m[0] }))
      .sort((a, b) => a.n - b.n)
    if (!files.length) throw new Error('aucune page de texte extraite du PDF')
    return await Promise.all(files.map((f) => readFile(join(dir, f.name), 'utf8')))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

export const ghostscriptReader: PdfTextReader = { isAvailable: hasGhostscript, pages: pdfPages }
