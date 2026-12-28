// The eye's detection threshold at night: A. Crumey, "Human contrast threshold
// and astronomical visibility", MNRAS 442, 2600 (2014), arXiv:1405.4209.
// Equation numbers below are the paper's.

const R1 = 6.505e-4, R2 = -8.461e-4, K1 = 7.633e-3, K2 = -7.174e-3 // eqs 48, 49
const Q = 0.6
const DARKEST = 1e-5 // cd/m²; darker than this looks no darker (eq. 50)
const BRIGHTEST = 0.1 // upper end of the night-vision model
export const ARCMIN_SR = (Math.PI / 10800) ** 2
const ZERO_POINT_LUX = 2.54e-6 // illuminance of a magnitude 0 star

export const luminance = (mag) => 10 ** ((12.58 - mag) / 2.5) // mag/arcsec² to cd/m²
const clamp = (b) => Math.min(BRIGHTEST, Math.max(DARKEST, b))

// Threshold contrast for a target of area A (steradians) on background B (eq. 47).
export function threshold(A, B) {
  const b = clamp(B) ** -0.25
  const R = (R1 * b + R2) ** 2
  const Cinf = K1 * b + K2
  return ((R / A) ** Q + Cinf ** Q) ** (1 / Q)
}

// Field factor times the telescope factor of √2 (one eye): φ.
export const FIELD_FACTOR = { beginner: 2.4, some: 2, experienced: 1.4 }

// A telescope and eyepiece. transmission is the share of light that gets through.
export function optics({ aperture, focal, eyepiece, pupil = 7, transmission = 0.75 }) {
  const power = focal / eyepiece
  const exit = aperture / power
  // How much the view dims compared with the naked eye.
  const dim = (Math.min(exit, pupil) / pupil) ** 2 * transmission
  return { power, exit, dim, transmission, pupil, aperture }
}

// How many times more contrast than needed an extended object has (1 = just
// visible). mu and sky are surface brightnesses, area in arcmin². keepObject
// and keepSky are the shares of each light that a filter passes.
export function contrastRatio({ mu, sky, area, view, field, keepObject = 1, keepSky = 1 }) {
  const contrast = (luminance(mu) * keepObject) / (luminance(sky) * keepSky)
  const seen = luminance(sky) * keepSky * view.dim
  const apparent = area * ARCMIN_SR * view.power ** 2
  return contrast / (Math.SQRT2 * field * threshold(apparent, seen))
}

// Faintest star visible through the telescope (eq. 68).
export function limitingMagnitude({ sky, view, field }) {
  const Ba = clamp(luminance(sky) * view.dim)
  // The eye's share of the aperture: all of it unless the exit pupil overfills.
  const wide = Math.max(view.exit, view.pupil) / 1000
  const lux = (wide / (view.aperture / 1000)) ** 2 * (Math.SQRT2 * field / view.transmission) *
    (R1 * Ba ** 0.25 + R2 * Ba ** 0.5) ** 2
  return -2.5 * Math.log10(lux / ZERO_POINT_LUX)
}

// Faintest star with no telescope (eq. 53).
export function nakedEyeLimit(sky, F = 2) {
  const B = luminance(sky)
  return -2.5 * Math.log10((F * (R1 * B ** 0.25 + R2 * B ** 0.5) ** 2) / ZERO_POINT_LUX)
}
