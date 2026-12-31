// The write-up of how the sky score was built and tested, shown over the page.
// docs/weather-forecast-report.md and its figures are copies from the
// feature/weather-score branch: edit them there, then copy them across.
import { marked } from 'marked'
import report from '../../docs/weather-forecast-report.md?raw'

const figures = import.meta.glob('../../docs/figures/weather/*.png', { eager: true, query: '?url', import: 'default' })
// Where the report's links to other files lead.
const SOURCE = 'https://github.com/stephentate0001/satfov/blob/feature/weather-score/docs/'

// A heading's name as GitHub writes it, which the report's contents links use.
const slug = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}\- _]/gu, '').replace(/ /g, '-')
const OUTSIDE = { target: '_blank', rel: 'noreferrer' }

function wrap(node, tag, attributes) {
  const outer = node.ownerDocument.createElement(tag)
  for (const [name, value] of Object.entries(attributes)) outer.setAttribute(name, value)
  node.replaceWith(outer)
  outer.append(node)
}

function toHtml() {
  const doc = new DOMParser().parseFromString(marked.parse(report), 'text/html')
  for (const heading of doc.querySelectorAll('h2, h3')) heading.id = `report-${slug(heading.textContent)}`
  for (const a of doc.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href')
    if (href.startsWith('#')) continue
    for (const [name, value] of Object.entries({ href: new URL(href, SOURCE).href, ...OUTSIDE })) a.setAttribute(name, value)
  }
  // Tapping a figure opens it full size, which matters on a phone.
  for (const img of doc.querySelectorAll('img')) {
    const url = figures[`../../docs/${img.getAttribute('src')}`]
    img.setAttribute('src', url)
    wrap(img, 'a', { href: url, ...OUTSIDE })
  }
  for (const table of doc.querySelectorAll('table')) wrap(table, 'div', { class: 'table-scroll' })
  return doc.body.innerHTML
}

const html = toHtml()

// Contents links scroll within the report, since the URL hash picks the page.
function follow(e) {
  const href = e.target.closest('a')?.getAttribute('href')
  if (!href?.startsWith('#')) return
  e.preventDefault()
  e.currentTarget.querySelector(`[id="report-${href.slice(1)}"]`)?.scrollIntoView()
}

export default function Report() {
  return <article className="report" onClick={follow} dangerouslySetInnerHTML={{ __html: html }} />
}
