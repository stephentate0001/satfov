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

// Replays the coming year once with each past year's weather, shooting on the
// chosen nights whenever it was clear, until the project is done.
export function replay(nights, history, { goal = 1, weekdays = null }) {
  const startYear = nights[0].date.getFullYear()
  const trials = []
  for (let back = startYear - history.last; back <= startYear - history.first; back++) {
    let done = 0, hours = 0, shot = 0, finish = null, complete = true
    for (let i = 0; i < nights.length && finish === null; i++) {
      const night = nights[i]
      if (!night.progress || (weekdays && !weekdays.includes(night.date.getDay()))) continue
      const was = wasClear(night, night.date.getFullYear() - back, history.cloud)
      if (was === null) { complete = false; break } // that year runs past the record
      if (!was) continue
      done += night.progress / goal
      hours += night.hours
      shot++
      if (done >= 1) finish = i
    }
    if (complete || finish !== null) trials.push({ year: startYear - back, finish, done: Math.min(1, done), hours, shot })
  }
  return trials
}

// The value a share p of the sorted list falls at or below.
export const quantile = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]
}
