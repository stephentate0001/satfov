import { useEffect, useState } from 'react'
import { getCameras } from './api'
import { frameFor, loadSettings, missing } from './settings'

// What each tool is for, in the order you would use them.
const TOOLS = [
  { href: '#/sky', name: 'Sky Explorer', what: 'A sky you can drag, zoom and move through time, from your own location. Point at anything to see what it is, and open it on the target list or print its charts.' },
  { href: '#/targets', name: 'Targets', what: 'Every object worth your nights, ranked for your sky and your equipment, with a picture, the best hours and an imaging plan. Switch between a camera and an eyepiece.' },
  { href: '#/charts', name: 'Star charts', what: 'Printable charts for finding an object by hand: where to look, the finder view and the eyepiece view, the right way up for your kit.' },
  { href: '#/calendar', name: 'Target calendar', what: 'How much of a target you can usually get done each month, allowing for the cloud this place really had in past years.' },
  { href: '#/map', name: 'Map', what: 'Sky brightness anywhere in the world, from the light pollution atlas. Click a spot to see what the sky is like there.' },
  { href: '#/drive', name: 'Worth the drive?', what: 'Darker places within reach of you, weighed against how long it takes to get to them.' },
  { href: '#/check', name: 'Check my sub', what: 'Drop in one raw frame and a dark. It says whether the exposure was long enough to swamp the read noise, and how the real sky compared with the plan.' },
  { href: '#/satfov', name: 'Satellites', what: 'How many satellites cross a patch of sky, and when, so you know what will streak your frames.' },
]

export default function Welcome() {
  const [ready, setReady] = useState(null) // null while the cameras load

  useEffect(() => {
    let live = true
    getCameras()
      .then((cameras) => { if (live) setReady(!missing(loadSettings(), frameFor(loadSettings().setup, cameras))) })
      .catch(() => { if (live) setReady(false) })
    return () => { live = false }
  }, [])

  return (
    <div className="app welcome">
      <h1>Astrophotography tools</h1>
      <p className="lede">
        Planning for astrophotographers and visual observers. Everything runs in this browser:
        nothing about you or your location is sent anywhere.
      </p>

      <section className="start">
        {ready === false && (
          <>
            <h2>Start here</h2>
            <p>Tell it where you observe from and what you observe with. Everything else follows from that.</p>
            <p className="row"><a className="primary-link" href="#/setup">Set up →</a></p>
          </>
        )}
        {ready && (
          <>
            <h2>Pick up where you left off</h2>
            <p className="row">
              <a className="primary-link" href="#/sky">Browse the sky →</a>
              <a className="primary-link" href="#/targets">Targets for tonight →</a>
            </p>
            <p className="muted">Your setup is saved. Change it any time on the <a href="#/setup">Setup</a> tab.</p>
          </>
        )}
        {ready === null && <p className="muted">Loading…</p>}
      </section>

      <h2>The tools</h2>
      <div className="tool-grid">
        {TOOLS.map((t) => (
          <a className="tool" key={t.href} href={t.href}>
            <h3>{t.name}</h3>
            <p>{t.what}</p>
          </a>
        ))}
      </div>
    </div>
  )
}
