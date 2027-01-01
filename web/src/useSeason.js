// What the two planning pages share: the chosen target, a year of nights for
// it, and the cloud history for the site.
import { useEffect, useMemo, useState } from 'react'
import { getCameras, getTargets } from './api'
import { getHistory } from './climate'
import { observingDay } from './nights'
import { entryFor } from './planner'
import { clearChances, planYear } from './season'
import { frameFor, loadSettings, missing, skySqm, wellDepth } from './settings'
import { lookupTarget } from './staticSearch'

const REMEMBERED = 'season-target'

export function useSeason(first) {
  const [settings] = useState(loadSettings)
  const [data, setData] = useState(null)
  const [name, setName] = useState(() => localStorage.getItem(REMEMBERED) || 'M31')
  const [nights, setNights] = useState(null)
  const [history, setHistory] = useState(null)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const { observer, setup, sky } = settings

  useEffect(() => {
    Promise.all([getCameras(), getTargets()]).then(([cameras, targets]) => setData({ cameras, targets }))
      .catch((e) => setError(e.message))
  }, [])

  const frame = data && frameFor(setup, data.cameras)
  const problem = data ? missing(settings, frame) : ''

  // The object typed, once it names one.
  const found = useMemo(() => {
    if (!data || !name.trim()) return null
    try {
      const target = lookupTarget(name.trim(), data.targets)
      return { target, entry: entryFor(target, data.targets) }
    } catch { return null }
  }, [data, name])
  const entry = found?.entry
  const ready = data && !problem

  useEffect(() => {
    if (!ready) return
    getHistory(observer.lat, observer.lon).then(setHistory).catch((e) => setError(e.message))
  }, [ready])

  useEffect(() => {
    setNights(null)
    if (!ready || !entry) return
    localStorage.setItem(REMEMBERED, name)
    let stale = false
    const options = { targets: data.targets, entries: [entry], sqm: skySqm(sky), cameraType: sky.cameraType,
      filters: sky.filters[sky.cameraType], frame, fRatio: frame.f_ratio, minAlt: Number(sky.minAlt) || 0,
      readNoise: Number(sky.readNoise) || 1.5, maxSub: sky.maxSub, wellE: wellDepth(setup, data.cameras),
      seeingArcsec: Number(setup.seeing_arcsec) || 2, clipMag: sky.clipMag }
    planYear({
      observer: { lat: Number(observer.lat), lon: Number(observer.lon), alt_m: Number(observer.alt_m) || 0 },
      options, window: { start: sky.startTime, end: sky.endTime }, first: first || observingDay(),
      onProgress: (p) => { if (stale) throw new Error('stale'); setProgress(p) },
    }).then((result) => { if (!stale) setNights(result) })
      .catch((e) => { if (!stale) setError(e.message) })
    return () => { stale = true }
  }, [ready, entry?.name, first])

  const chances = useMemo(() => nights && history && clearChances(nights, history), [nights, history])

  let status = error || problem
  if (!status && data && !found) status = 'Choose a target from the list.'
  else if (!status && found && !entry) status = `${found.target.label} is a ${found.target.type || 'point'}, which the planner has no imaging rule for.`
  else if (!status && !chances) status = !nights ? `Planning each night… ${Math.round(progress * 100)}%` : 'Loading ten years of cloud history…'
  return { name, setName, entry, target: found?.target, nights, history, chances, status, problem }
}
