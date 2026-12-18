import { execFile } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ghostscriptReader } from './ghostscript'

vi.mock('node:child_process', () => {
  // promisify(execFile) enveloppe un simulacre appelé en style callback (dernier argument).
  const execFile = vi.fn()
  return { execFile }
})
vi.mock('node:fs/promises', () => ({
  mkdtemp: vi.fn(),
  readFile: vi.fn(),
  readdir: vi.fn(),
  rm: vi.fn(),
  writeFile: vi.fn(),
}))
vi.mock('node:os', () => ({ tmpdir: () => '/tmp' }))

type Callback = (error: Error | null, result?: { stdout: string; stderr: string }) => void
const succeed = () => vi.mocked(execFile).mockImplementation(((...args: unknown[]) => {
  ;(args.at(-1) as Callback)(null, { stdout: '', stderr: '' })
}) as never)
const failWith = (error: Error) => vi.mocked(execFile).mockImplementation(((...args: unknown[]) => {
  ;(args.at(-1) as Callback)(error)
}) as never)

describe('ghostscriptReader', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(mkdtemp).mockResolvedValue('/tmp/sync-polls-pdf-x')
  })

  describe('isAvailable', () => {
    it('vrai quand « gs --version » réussit (délai de 10 s)', async () => {
      succeed()

      await expect(ghostscriptReader.isAvailable()).resolves.toBe(true)
      expect(execFile).toHaveBeenCalledTimes(1)
      expect(vi.mocked(execFile).mock.calls[0]!.slice(0, 3)).toEqual(['gs', ['--version'], { timeout: 10_000 }])
    })

    it('faux quand la commande échoue', async () => {
      failWith(new Error('ENOENT'))

      await expect(ghostscriptReader.isAvailable()).resolves.toBe(false)
    })
  })

  describe('pages', () => {
    const pdf = new Uint8Array([1, 2])

    it('lit les pages dans l\'ordre numérique, ignore les autres fichiers, nettoie le dossier', async () => {
      succeed()
      vi.mocked(readdir).mockResolvedValue(['in.pdf', 'page-10.txt', 'page-2.txt', 'page-1.txt', 'page-x.txt'] as never)
      vi.mocked(readFile).mockImplementation((async (path: string) => `texte ${path.split('/').pop()}`) as never)

      await expect(ghostscriptReader.pages(pdf)).resolves.toEqual(['texte page-1.txt', 'texte page-2.txt', 'texte page-10.txt'])

      expect(mkdtemp).toHaveBeenCalledWith('/tmp/sync-polls-pdf-')
      expect(writeFile).toHaveBeenCalledWith('/tmp/sync-polls-pdf-x/in.pdf', pdf)
      expect(execFile).toHaveBeenCalledTimes(1)
      expect(vi.mocked(execFile).mock.calls[0]!.slice(0, 3)).toEqual([
        'gs',
        [
          '-q',
          '-dNOPAUSE',
          '-dBATCH',
          '-dSAFER',
          '-sDEVICE=txtwrite',
          '-sOutputFile=/tmp/sync-polls-pdf-x/page-%d.txt',
          '/tmp/sync-polls-pdf-x/in.pdf',
        ],
        { timeout: 90_000 },
      ])
      expect(rm).toHaveBeenCalledWith('/tmp/sync-polls-pdf-x', { recursive: true, force: true })
    })

    it('Ghostscript échoue : erreur traduite, dossier nettoyé', async () => {
      failWith(new Error('crash'))

      await expect(ghostscriptReader.pages(pdf)).rejects.toThrow('Ghostscript a échoué sur le PDF')
      expect(readdir).not.toHaveBeenCalled()
      expect(rm).toHaveBeenCalledTimes(1)
    })

    it('aucune page produite : erreur explicite, dossier nettoyé', async () => {
      succeed()
      vi.mocked(readdir).mockResolvedValue(['in.pdf'] as never)

      await expect(ghostscriptReader.pages(pdf)).rejects.toThrow('aucune page de texte extraite du PDF')
      expect(readFile).not.toHaveBeenCalled()
      expect(rm).toHaveBeenCalledTimes(1)
    })
  })
})
