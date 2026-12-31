// The sky score: a blend of weather models fitted to what a satellite saw over
// Barrie in 2024 and 2025, and tested on 2026. blend.json is a copy of
// weather/data/blend.json, and this mirrors weather/blend.py and score.py; all
// three are built and tested on the feature/weather-score branch.

const BARRIE = { lat: 44.39, lon: -79.69 }
const REACH_KM = 200 // fitted for Barrie, so only used around it
export const SCORE_NIGHTS = 7 // tonight and six more
export const NEAR_NIGHTS = 2 // after these the fine-scale models run out
export const FIRM_NIGHTS = 3 // after these, a rough outlook
export const USEFUL_NIGHTS = 5 // after these, little better than the usual odds

export function nearBarrie(lat, lon) {
  const rad = Math.PI / 180
  const x = (Number(lon) - BARRIE.lon) * rad * Math.cos(((Number(lat) + BARRIE.lat) / 2) * rad)
  const y = (Number(lat) - BARRIE.lat) * rad
  return 6371 * Math.hypot(x, y) <= REACH_KM
}

export const recipeModels = (blend) => [...new Set([...Object.keys(blend.near.weights), ...Object.keys(blend.far.weights)])]

// Straight lines between the knots of the calibration curve, flat beyond its ends.
function curveAt(x, [xs, ys]) {
  if (x <= xs[0]) return ys[0]
  for (let i = 1; i < xs.length; i++) {
    if (x <= xs[i]) return ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - xs[i - 1])) / (xs[i] - xs[i - 1])
  }
  return ys[ys.length - 1]
}

// Expected cloud (0-1) for one hour; values is {model: cloud %}. null if the
// models with a forecast carry less than half of the recipe's weight.
function blendHour(values, recipe) {
  let sum = 0, have = 0, all = 0
  for (const [model, weight] of Object.entries(recipe.weights)) {
    all += weight
    const v = values[model]
    if (v === undefined || v === null) continue
    sum += weight * v
    have += weight
  }
  if (have < all / 2) return null
  const mixed = sum / have / 100
  return recipe.curve ? curveAt(mixed, recipe.curve) : mixed
}

const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length

// The night's expected share of clear sky (0-1), and the least and most that
// single models give. models: {model: Map(unix hour, cloud %)}; hours: the unix
// hour of each step of the session.
export function blendNight(models, hours, recipe) {
  const names = Object.keys(recipe.weights)
  const cloud = hours.map((t) => blendHour(Object.fromEntries(names.map((m) => [m, models[m]?.get(t)])), recipe))
  if (!cloud.length || cloud.some((c) => c === null)) return null
  const alone = names.map((m) => hours.map((t) => models[m]?.get(t)))
    .filter((values) => values.every((v) => v !== undefined && v !== null))
    .map((values) => 1 - mean(values) / 100)
  return { clear: 1 - mean(cloud), range: alone.length ? [Math.min(...alone), Math.max(...alone)] : null }
}
