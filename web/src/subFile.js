// Reads a raw camera frame (FITS or XISF) and its header. Nothing is uploaded.

const text = (bytes) => new TextDecoder('latin1').decode(bytes)

function cardValue(raw) {
  const quoted = /^\s*'((?:[^']|'')*)'/.exec(raw)
  if (quoted) return quoted[1].replace(/''/g, "'").trim()
  const plain = raw.split('/')[0].trim()
  const n = Number(plain)
  return plain !== '' && Number.isFinite(n) ? n : plain
}

function readFits(buffer) {
  const header = {}
  let offset = 0
  for (let done = false; !done; offset += 2880) {
    if (offset + 2880 > buffer.byteLength) throw new Error('The FITS header is incomplete.')
    const block = text(new Uint8Array(buffer, offset, 2880))
    for (let i = 0; i < 2880 && !done; i += 80) {
      const card = block.slice(i, i + 80)
      const name = card.slice(0, 8).trim()
      if (name === 'END') done = true
      else if (card.slice(8, 10) === '= ') header[name] = cardValue(card.slice(10))
    }
  }
  const { BITPIX, NAXIS1: width, NAXIS2: height, NAXIS, BZERO = 0, BSCALE = 1 } = header
  if (BITPIX !== 16 || NAXIS !== 2) throw new Error('This is not a raw 16-bit frame. Use a sub straight from the camera, not a calibrated or stacked image.')
  if (offset + width * height * 2 > buffer.byteLength) throw new Error('The file is shorter than its header says.')
  const view = new DataView(buffer, offset, width * height * 2)
  const data = new Uint16Array(width * height)
  for (let i = 0; i < data.length; i++) data[i] = Math.max(0, Math.min(65535, view.getInt16(i * 2) * BSCALE + BZERO))
  return { header, width, height, data }
}

function readXisf(buffer) {
  const length = new DataView(buffer).getUint32(8, true)
  const xml = new TextDecoder().decode(new Uint8Array(buffer, 16, length))
  const image = /<Image\s[^>]*>/.exec(xml)?.[0]
  const attr = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1]
  const header = {}
  for (const [tag] of xml.matchAll(/<FITSKeyword\s[^>]*>/g)) {
    const value = (attr(tag, 'value') || '').replace(/&apos;/g, "'")
    header[attr(tag, 'name')] ??= cardValue(value)
  }
  const [width, height, channels] = (image && attr(image, 'geometry') || '').split(':').map(Number)
  if (channels !== 1 || attr(image, 'sampleFormat') !== 'UInt16' || attr(image, 'compression')) {
    throw new Error('This XISF is not an uncompressed raw 16-bit frame. Use a sub straight from the camera, not a calibrated or stacked image.')
  }
  const [, start, size] = attr(image, 'location').split(':').map(Number)
  if (size !== width * height * 2 || start + size > buffer.byteLength) throw new Error('The XISF image data is incomplete.')
  return { header, width, height, data: new Uint16Array(buffer.slice(start, start + size)) }
}

export function readFrame(buffer) {
  const start = text(new Uint8Array(buffer, 0, Math.min(8, buffer.byteLength)))
  const frame = start === 'XISF0100' ? readXisf(buffer) : start.startsWith('SIMPLE') ? readFits(buffer) : null
  if (!frame) throw new Error('Choose a FITS or XISF file.')
  const { header } = frame
  if (/master|stack/i.test(header.IMAGETYP || '') || header.STACKCNT > 1 || header.NCOMBINE > 1) {
    throw new Error('This is a stacked image. Choose a single sub.')
  }
  return frame
}

const num = (...values) => values.find((v) => typeof v === 'number' && v > 0) ?? ''

const FILTER_NAMES = [
  [/^(l|lum|luminance)$/i, 'L'], [/^(r|red)$/i, 'R'], [/^(g|green)$/i, 'G'], [/^(b|blue)$/i, 'B'],
  [/^(h|ha|h-?alpha|h_alpha)$/i, 'Ha'], [/^(o|o3|oiii)$/i, 'OIII'], [/^(s|s2|sii)$/i, 'SII'],
  [/^(ircut|uvir|uv\/ir|nofilter|none|clear)/i, 'colour'],
  [/^(lp|duo|dual|l-?extreme|l-?enhance|l-?ultimate|hao)/i, 'HaOIII'], // Seestar calls its dual-band "LP"
]

export const filterKey = (name, colour) => {
  const found = FILTER_NAMES.find(([re]) => re.test(String(name || '').trim()))?.[1]
  return found || (name ? '' : colour ? 'colour' : '')
}

// What the header says, in the units the page uses. Blank where it says nothing.
export function frameInfo({ header: h, width, height }) {
  const focal = num(h.FOCALLEN)
  // Some programs write the f-number as APERTURE.
  const aperture = num(h.APTDIA, h.APERTURE > 20 ? h.APERTURE : focal && h.APERTURE > 0 ? focal / h.APERTURE : null)
  const date = h['DATE-OBS'] ? new Date(`${String(h['DATE-OBS']).replace(/Z$/, '')}Z`) : null
  const degrees = (v) => (typeof v === 'number' ? v : null)
  return {
    object: String(h.OBJECT || ''),
    ra: degrees(h.RA), dec: degrees(h.DEC),
    lat: degrees(h.SITELAT ?? h['OBSGEO-B']), lon: degrees(h.SITELONG ?? h['OBSGEO-L']),
    time: date && !Number.isNaN(date.getTime()) ? date : null,
    seconds: num(h.EXPTIME, h.EXPOSURE),
    focal, aperture: aperture && Math.round(aperture * 10) / 10,
    pixel: Math.round(num(h.XPIXSZ, h.PIXSIZE1) * 1000) / 1000 || '',
    bayer: Boolean(h.BAYERPAT), bayerPattern: String(h.BAYERPAT || '').toUpperCase(),
    filterName: String(h.FILTER || ''),
    filter: filterKey(h.FILTER, h.BAYERPAT),
    camera: String(h.INSTRUME || ''),
    egain: num(h.EGAIN),
    gain: h.GAIN ?? '', offset: h.OFFSET ?? '', width, height,
  }
}
