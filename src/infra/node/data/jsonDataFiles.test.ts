import { readFile, writeFile } from 'node:fs/promises'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createJsonDataFiles } from './jsonDataFiles'

vi.mock('node:fs/promises', () => ({ readFile: vi.fn(), writeFile: vi.fn() }))

const DIR = new URL('file:///data/')

describe('createJsonDataFiles', () => {
  beforeEach(() => vi.clearAllMocks())

  it.each([
    ['readPolls', 'polls-2027.json'],
    ['readPollHistory', 'polls-history-2027.json'],
    ['readChoiceUncertainty', 'choice-uncertainty-2027.json'],
    ['readDeclaredTransfers', 'transfers-2027-declared.json'],
  ] as const)('%s lit et analyse %s', async (method, name) => {
    vi.mocked(readFile).mockResolvedValue('{"k":[1]}')

    await expect(createJsonDataFiles(DIR)[method]()).resolves.toEqual({ k: [1] })
    expect(readFile).toHaveBeenCalledTimes(1)
    expect(readFile).toHaveBeenCalledWith(new URL(name, DIR), 'utf8')
  })

  it.each([
    ['writePolls', 'polls-2027.json'],
    ['writePollHistory', 'polls-history-2027.json'],
    ['writeChoiceUncertainty', 'choice-uncertainty-2027.json'],
  ] as const)('%s écrit %s en JSON indenté avec retour à la ligne final', async (method, name) => {
    await createJsonDataFiles(DIR)[method]({ k: 1 } as never)

    expect(writeFile).toHaveBeenCalledTimes(1)
    expect(writeFile).toHaveBeenCalledWith(new URL(name, DIR), '{\n  "k": 1\n}\n')
  })

  it('propage l\'échec de lecture et un JSON invalide', async () => {
    vi.mocked(readFile).mockRejectedValueOnce(new Error('ENOENT')).mockResolvedValueOnce('pas du json')
    const files = createJsonDataFiles(DIR)

    await expect(files.readPolls()).rejects.toThrow('ENOENT')
    await expect(files.readPolls()).rejects.toThrow(SyntaxError)
  })

  it('utilise par défaut le dossier src/data', async () => {
    vi.mocked(readFile).mockResolvedValue('{}')

    await createJsonDataFiles().readPolls()

    const url = vi.mocked(readFile).mock.calls[0]![0] as URL
    expect(url.pathname.endsWith('/src/data/polls-2027.json')).toBe(true)
  })
})
