// The map behind "Worth the drive?": every point in range, coloured by the net
// hours gained or lost by driving there.
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useRef } from 'react'
import { artificial, sampler, sqmOf } from './atlas'
import { offset } from './darkSpots'

// A diverging pair with a neutral grey at break-even.
export const LOSS = [227, 73, 72]
export const EVEN = [240, 239, 236]
export const GAIN = [42, 120, 214]
export const rgb = (c) => `rgb(${c.join(',')})`
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))
const SIZE = 128
const hours = (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} h`

const Overlay = L.GridLayer.extend({
  createTile(coords) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = SIZE
    const map = this._map
    const at = (x, y) => map.unproject([(coords.x + x / SIZE) * 256, (coords.y + y / SIZE) * 256], coords.z)
    const ctx = canvas.getContext('2d')
    const image = ctx.createImageData(SIZE, SIZE)
    const lons = Array.from({ length: SIZE }, (_, x) => at(x + 0.5, 0).lng)
    const { colourAt } = this.options
    for (let y = 0; y < SIZE; y++) {
      const lat = at(0, y + 0.5).lat
      for (let x = 0; x < SIZE; x++) {
        const colour = colourAt(lat, lons[x])
        if (colour) image.data.set([...colour, 255], (y * SIZE + x) * 4)
      }
    }
    ctx.putImageData(image, 0, 0)
    return canvas
  },
})

// valueOf(km, sqm) gives {net, worth, drive}; range is [lowest, highest] net.
export default function DriveMap({ home, radius, valueOf, range, best }) {
  const box = useRef(null)
  const map = useRef(null)

  useEffect(() => {
    const m = L.map(box.current)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 14,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(m)
    map.current = m
    return () => m.remove()
  }, [])

  useEffect(() => {
    const [north] = offset(home.lat, home.lon, radius, 0)
    const [, east] = offset(home.lat, home.lon, 0, radius)
    map.current.fitBounds([[2 * home.lat - north, 2 * home.lon - east], [north, east]])
  }, [home.lat, home.lon, radius])

  useEffect(() => {
    const m = map.current
    const layers = L.layerGroup().addTo(m)
    let stale = false
    const [north] = offset(home.lat, home.lon, radius, 0)
    const [, east] = offset(home.lat, home.lon, 0, radius)
    sampler({ north, south: 2 * home.lat - north, west: 2 * home.lon - east, east }, false).then((read) => {
      if (stale) return
      const centre = L.latLng(home.lat, home.lon)
      const pointAt = (lat, lon) => {
        const km = centre.distanceTo([lat, lon]) / 1000
        return km > radius ? null : { km, sqm: sqmOf(artificial(read(lat, lon))) }
      }
      const colourAt = (lat, lon) => {
        const p = pointAt(lat, lon)
        if (!p) return null
        const { net } = valueOf(p.km, p.sqm)
        const end = net < 0 ? range[0] : range[1]
        return mix(EVEN, net < 0 ? LOSS : GAIN, end ? Math.min(1, net / end) : 0)
      }
      new Overlay({ colourAt, opacity: 0.65, maxZoom: 14,
        attribution: 'Sky brightness: <a href="https://doi.org/10.5880/GFZ.1.4.2016.001">Falchi et al.</a>, CC BY-NC 4.0' }).addTo(layers)
      L.circle(centre, { radius: radius * 1000, color: '#555', weight: 1, fill: false, interactive: false }).addTo(layers)
      const dot = (where, fillColor, label) => L.circleMarker(where, { radius: 7, color: '#fff', weight: 2, fillColor, fillOpacity: 1 })
        .bindTooltip(label).addTo(layers)
      dot(centre, '#111', 'Home')
      if (best) dot([best.lat, best.lon], '#d4a24e', `Best value: ${hours(best.net)}`)
      const readout = L.tooltip()
      const show = (e) => {
        const p = pointAt(e.latlng.lat, e.latlng.lng)
        if (!p) { readout.remove(); return }
        const v = valueOf(p.km, p.sqm)
        readout.setLatLng(e.latlng).setContent(
          `<b>Net ${hours(v.net)}</b><br>${p.km.toFixed(0)} km · sky ${p.sqm.toFixed(2)}<br>drive ${v.drive.toFixed(1)} h · worth ${v.worth.toFixed(1)} h`).addTo(m)
      }
      m.on('mousemove click', show)
      layers.on('remove', () => { m.off('mousemove click', show); readout.remove() })
    })
    return () => { stale = true; layers.remove() }
  }, [home.lat, home.lon, radius, valueOf, range[0], range[1], best?.lat, best?.lon])

  return <div className="map" ref={box} />
}
