// How the star charts and the Sky Explorer mark things.

export const INK = '#111' // on paper

const GREEK = { Alp: 'α', Bet: 'β', Gam: 'γ', Del: 'δ', Eps: 'ε', Zet: 'ζ', Eta: 'η', The: 'θ', Iot: 'ι', Kap: 'κ',
  Lam: 'λ', Mu: 'μ', Nu: 'ν', Xi: 'ξ', Omi: 'ο', Pi: 'π', Rho: 'ρ', Sig: 'σ', Tau: 'τ', Ups: 'υ', Phi: 'φ',
  Chi: 'χ', Psi: 'ψ', Ome: 'ω' }
// A Bayer letter as it is written: "Alp-2" is α².
export const greek = (bayer) => {
  const [letter, number] = bayer.split('-')
  return (GREEK[letter] || letter) + (number ? '¹²³⁴⁵⁶⁷⁸⁹'[number - 1] || number : '')
}

// Deep-sky symbols: [shape, fill, outline] on paper.
const NEBULA = ['square', '#d6efc4', '#2f6b17']
const GALAXY = ['ellipse', '#c4def5', '#1b5e96']
export const SYMBOLS = {
  galaxy: GALAXY, 'galaxy pair': GALAXY, 'galaxy triplet': GALAXY, 'galaxy group': GALAXY,
  'open cluster': ['open', '#fdf0a6', '#7a6000'], 'stellar association': ['open', '#fdf0a6', '#7a6000'],
  'globular cluster': ['globular', '#ffcb80', '#8a4b00'], 'planetary nebula': ['planetary', '#d6efc4', '#2f6b17'],
  'cluster + nebula': ['cluster', '#d6efc4', '#2f6b17'], 'HII region': NEBULA, 'emission nebula': NEBULA,
  'reflection nebula': NEBULA, 'supernova remnant': NEBULA, nebula: NEBULA, 'dark nebula': ['dark', 'none', '#444'],
  planet: ['planet', INK, INK],
}
export const LEGEND = { ellipse: 'Galaxy', open: 'Open cluster', globular: 'Globular', planetary: 'Planetary',
  cluster: 'Cluster + nebula', square: 'Nebula', dark: 'Dark nebula', planet: 'Planet' }

// Outline colours on the night sky, by shape: the same families as on paper.
export const NIGHT_COLOURS = { ellipse: '#86b6f2', open: '#e4d26a', globular: '#f2ab55', planetary: '#7fd6a8',
  cluster: '#8bd089', square: '#8bd089', dark: '#98a0b0' }
