// One target over the coming year, against the cloud of past years.
import { inWindow, nightSamples, rankTargets, DARK_SUN_DEG } from './planner.js'
import { clearShare, day } from './nights.js'
import { CLEAR_ENOUGH } from './schedule.js'

export const HORIZON = 365

// The planner's view of each of the next 365 nights, taking the sky as clear.
// progress: the share of the whole project that night would get done.
export async function planYear({ observer, options, window, first, onProgress }) {
  const nights = []
  for (let i = 0; i < HORIZON; i++) {
    const date = new Date(`${first}T12:00:00`)
    date.setDate(date.getDate() + i)
    const samples = nightSamples(observer, day(date))
    const r = rankTargets({ ...options, samples, window })[0]
    const plan = r?.plan
    nights.push({
      date,
      dark: samples.filter((s) => s.sunAlt <= DARK_SUN_DEG && inWindow(s.time, window)),
      hours: plan?.tonightHours || 0,
      wanted: plan?.wantedHours || null,
      progress: plan ? plan.tonightHours / plan.wantedHours : 0,
      maxAlt: r?.maxAlt || 0,
      filters: r?.filters || [],
    })
    if (i % 15 === 14) {
      onProgress?.((i + 1) / HORIZON)
      await new Promise((resolve) => setTimeout(resolve)) // let the page draw
    }
  }
  return nights
}

// Whether the same night was clear in an earlier year; null if not on record.
function wasClear(night, year, cloud) {
  const shift = year - night.date.getFullYear()
  const moved = night.dark.map((s) => {
    const time = new Date(s.time)
    time.setFullYear(time.getFullYear() + shift)
    return { ...s, time }
  })
  const share = clearShare(cloud, moved, {})
  return share === null ? null : share >= CLEAR_ENOUGH
}

// For each night: the share of past years in which it was clear.
export function clearChances(nights, history) {
  return nights.map((night) => {
    let clear = 0, known = 0
    for (let y = history.first; y <= history.last; y++) {
      const was = wasClear(night, y, history.cloud)
      if (was !== null) { known++; clear += was }
    }
    return known ? clear / known : null
  })
}
