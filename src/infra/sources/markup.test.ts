import { describe, expect, it } from 'vitest'
import { text } from './markup'

describe('text', () => {
  it.each([
    ['texte simple', 'Sondage', 'Sondage'],
    ['espaces réduits et bords retirés', '  a \n\t b  ', 'a b'],
    ['section CDATA dépliée', '<![CDATA[Ifop & Fiducial]]>', 'Ifop & Fiducial'],
    ['CDATA multiligne', '<![CDATA[a\nb]]>', 'a b'],
    ['entités nommées', '&amp;&lt;&gt;&quot;&apos;&nbsp;x', '&<>"\' x'],
    ['entité décimale', '&#233;t&#233;', 'été'],
    ['entité hexadécimale (casse mixte)', '&#xE9;&#X41;', 'éA'],
    ['entité nommée inconnue : conservée', '&inconnue; x', '&inconnue; x'],
    ['chaîne vide', '', ''],
  ])('%s', (_label, input, expected) => {
    expect(text(input)).toBe(expected)
  })
})
