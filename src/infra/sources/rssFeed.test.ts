import { describe, expect, it } from 'vitest'
import { parseFeed } from './rssFeed'

const item = (inner: string) => `<item>${inner}</item>`

describe('parseFeed', () => {
  it('extrait titre, lien et jour de publication (UTC) de chaque publication', () => {
    const xml = `<rss><channel>
      ${item('<title><![CDATA[Baromètre &amp; co]]></title><link>https://a</link><pubDate>Mon, 14 Dec 2026 10:00:00 GMT</pubDate>')}
      ${item('<title>Autre</title><link> https://b </link><pubDate>Tue, 15 Dec 2026 23:30:00 GMT</pubDate>')}
    </channel></rss>`

    expect(parseFeed(xml)).toEqual([
      { title: 'Baromètre & co', url: 'https://a', date: '2026-12-14' },
      { title: 'Autre', url: 'https://b', date: '2026-12-15' },
    ])
  })

  it.each([
    ['sans lien', '<title>t</title><pubDate>Mon, 14 Dec 2026 10:00:00 GMT</pubDate>'],
    ['lien vide', '<title>t</title><link></link><pubDate>Mon, 14 Dec 2026 10:00:00 GMT</pubDate>'],
    ['sans date', '<title>t</title><link>https://a</link>'],
    ['date invalide', '<title>t</title><link>https://a</link><pubDate>hier</pubDate>'],
  ])('ignore une publication %s', (_label, inner) => {
    expect(parseFeed(item(inner))).toEqual([])
  })

  it('titre absent : titre vide ; attributs sur la balise item acceptés', () => {
    const xml = '<item id="1"><link>https://a</link><pubDate>Mon, 14 Dec 2026 10:00:00 GMT</pubDate></item>'

    expect(parseFeed(xml)).toEqual([{ title: '', url: 'https://a', date: '2026-12-14' }])
  })

  it('flux vide ou sans publication : liste vide', () => {
    expect(parseFeed('')).toEqual([])
    expect(parseFeed('<rss><channel></channel></rss>')).toEqual([])
  })
})
