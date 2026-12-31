// A PDF of chart pages made in the browser, without the print window: each page
// is the chart drawn at 300 dots per inch and stored without loss.

const DPI = 300
const PAPER = { letter: [215.9, 279.4], a4: [210, 297] } // mm
const MARGIN = 10

const points = (mm) => ((mm * 72) / 25.4).toFixed(2)

// pages: [{ data, width, height, widthMm, heightMm }], where data is zlib-packed
// RGB, width and height are in pixels and widthMm and heightMm on paper.
export function pdfBytes(pages, paper = 'letter') {
  const [paperW, paperH] = PAPER[paper] || PAPER.letter
  const text = new TextEncoder()
  const parts = [], offsets = []
  let length = 0
  const push = (part) => {
    const bytes = typeof part === 'string' ? text.encode(part) : part
    parts.push(bytes)
    length += bytes.length
  }
  const object = (number, head, stream) => {
    offsets[number] = length
    push(`${number} 0 obj\n`)
    if (stream) {
      push(`<< ${head} /Length ${stream.length} >>\nstream\n`)
      push(stream)
      push('\nendstream\nendobj\n')
    } else push(`<< ${head} >>\nendobj\n`)
  }

  push('%PDF-1.5\n')
  // 1 is the catalogue and 2 the page list; then three objects to each page.
  const first = (i) => 3 + 3 * i
  object(1, '/Type /Catalog /Pages 2 0 R')
  object(2, `/Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${first(i)} 0 R`).join(' ')}]`)
  pages.forEach((p, i) => {
    const n = first(i)
    object(n, `/Type /Page /Parent 2 0 R /MediaBox [0 0 ${points(paperW)} ${points(paperH)}] ` +
      `/Contents ${n + 1} 0 R /Resources << /XObject << /Chart ${n + 2} 0 R >> >>`)
    // PDF counts from the bottom left; the chart sits at the top, centred.
    const left = (paperW - p.widthMm) / 2, bottom = paperH - MARGIN - p.heightMm
    object(n + 1, '', text.encode(`q ${points(p.widthMm)} 0 0 ${points(p.heightMm)} ${points(left)} ${points(bottom)} cm /Chart Do Q`))
    object(n + 2, `/Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} ` +
      '/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode', p.data)
  })
  const table = length
  push(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`)
  for (const at of offsets.slice(1)) push(`${String(at).padStart(10, '0')} 00000 n \n`)
  push(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`)

  const file = new Uint8Array(length)
  let at = 0
  for (const part of parts) {
    file.set(part, at)
    at += part.length
  }
  return file
}

// One chart drawn to pixels on white, as zlib-packed RGB.
async function picture(svg, paper) {
  const [paperW, paperH] = PAPER[paper] || PAPER.letter
  const { width: boxW, height: boxH } = svg.viewBox.baseVal // in mm on Letter
  const fit = Math.min(1, (paperW - 2 * MARGIN) / boxW, (paperH - 2 * MARGIN) / boxH)
  const widthMm = boxW * fit, heightMm = boxH * fit
  const width = Math.round((widthMm / 25.4) * DPI), height = Math.round((heightMm / 25.4) * DPI)

  const copy = svg.cloneNode(true)
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  copy.setAttribute('width', width)
  copy.setAttribute('height', height)
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    await new Promise((done, failed) => {
      image.onload = done
      image.onerror = () => failed(new Error('A chart could not be drawn.'))
      image.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, width, height)
    context.drawImage(image, 0, 0, width, height)
    const rgba = context.getImageData(0, 0, width, height).data
    const rgb = new Uint8Array(width * height * 3)
    for (let i = 0, j = 0; i < rgba.length; i += 4) {
      rgb[j++] = rgba[i]
      rgb[j++] = rgba[i + 1]
      rgb[j++] = rgba[i + 2]
    }
    const packed = new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'))
    return { data: new Uint8Array(await new Response(packed).arrayBuffer()), width, height, widthMm, heightMm }
  } finally {
    URL.revokeObjectURL(url)
  }
}

// Makes the file and hands it to the browser to save.
export async function savePdf(svgs, paper, name) {
  if (typeof CompressionStream === 'undefined') throw new Error('This browser can’t make the PDF. Use Print instead.')
  const pages = []
  for (const svg of svgs) pages.push(await picture(svg, paper)) // one at a time: each is large
  const url = URL.createObjectURL(new Blob([pdfBytes(pages, paper)], { type: 'application/pdf' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
