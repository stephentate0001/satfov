// What the visual planner needs beyond tonightCatalog.js.
//
// Galaxies, planetary nebulae and clusters use OpenNGC's V magnitude. The other
// figures here are approximate, hand-entered estimates and judgement calls: the
// surface brightness of nebulae, the brightest star of a cluster, and how
// rewarding each object is at the eyepiece (1-5).

// name: V magnitude from OpenNGC (B where V is missing). For M9, M10, M12, M14,
// M19 and M79 OpenNGC is out by 0.4 to 1.9, so those are from W. E. Harris's
// catalogue of globular clusters (2010). M40 is its two stars together.
export const MAGNITUDE = {
  M31: 3.44, M33: 5.79, M51: 8.36, M81: 6.92, M101: 7.9, M104: 8.59, M63: 8.61, M106: 9.29,
  M64: 8.52, M65: 9.32, M74: 9.31, M77: 9.29, NGC891: 10.01, NGC7331: 9.41, NGC4565: 10.0, NGC253: 7.3,
  NGC2403: 8.43, NGC6946: 9.05, IC342: 9.1, NGC2903: 8.91, NGC4631: 9.24,
  NGC925: 10.12, NGC1023: 9.47, NGC1055: 10.6, NGC2683: 9.69, NGC3344: 9.98, NGC4236: 9.77, NGC4395: 10.29,
  NGC5907: 10.37, NGC772: 10.3, NGC1232: 10.11, NGC7479: 11.09, IC10: 10.35, NGC6822: 8.8, IC1613: 9.54,
  IC2574: 10.46, NGC1560: 11.5, NGC7640: 11.01, NGC1961: 11.54, NGC2146: 10.69,
  M27: 7.4, M57: 8.8, M97: 9.9, M76: 10.1, NGC7293: 7.3, NGC2392: 9.61, NGC6543: 9.01, NGC40: 11.89,
  NGC246: 10.9, NGC1514: 10.19, NGC1501: 11.5, NGC2371: 11.2, NGC6781: 11.4, NGC7008: 10.7,
  M13: 5.8, M22: 5.1, M5: 5.95, M3: 6.39, M92: 6.52, M15: 6.3, M2: 6.25,
  M4: 5.4, M9: 7.72, M10: 6.6, M12: 6.7, M14: 7.59, M19: 6.77, M28: 6.9, M30: 7.1, M53: 7.79, M54: 7.7,
  M55: 6.49, M56: 8.4, M62: 6.45, M68: 7.96, M69: 7.64, M70: 7.87, M71: 8.19, M72: 8.96, M75: 8.26, M79: 7.73,
  M80: 7.3, M107: 7.93,
  M32: 8.13, M49: 8.28, M58: 10.3, M59: 9.56, M60: 8.79, M61: 10.25, M66: 8.92, M82: 8.3, M83: 7.21, M84: 9.79,
  M85: 9.05, M86: 8.86, M87: 9.0, M88: 10.33, M89: 10.08, M90: 9.54, M91: 10.96, M94: 8.24, M95: 9.77, M96: 9.21,
  M98: 10.84, M99: 9.84, M100: 9.47, M102: 9.89, M105: 9.27, M108: 10.05, M109: 9.88, M110: 8.15,
  M40: 9.1,
}

// Brightest stars, approximate: used for clusters.
export const BRIGHTEST_STAR = {
  M45: 2.9, M35: 8.2, M37: 9.2, M11: 8.0, NGC869: 6.6, NGC7789: 10.7,
  M13: 11.9, M22: 10.7, M5: 12.2, M3: 12.7, M92: 12.1, M15: 12.6, M2: 13.1,
  M4: 10.8, M9: 13.5, M10: 12.0, M12: 12.0, M14: 14.0, M19: 14.0, M28: 12.0, M30: 12.1, M53: 13.8, M54: 15.5,
  M55: 11.2, M56: 13.0, M62: 13.5, M68: 12.6, M69: 14.0, M70: 14.0, M71: 12.1, M72: 14.2, M75: 14.6, M79: 13.0,
  M80: 13.4, M107: 13.0,
  M6: 6.0, M7: 5.6, M18: 8.7, M21: 7.2, M23: 8.3, M24: 6.0, M25: 6.6, M26: 9.1, M29: 8.6, M34: 7.4, M36: 8.8,
  M38: 8.5, M39: 6.6, M41: 6.9, M44: 6.3, M46: 8.7, M47: 5.7, M48: 8.2, M50: 7.8, M52: 8.3, M67: 9.7, M93: 8.2,
  M103: 7.2, M40: 9.7, M73: 10.5,
}

// Nebulae: [estimated surface brightness of the brighter part (mag/arcsec²),
// its width and height in arcmin]
export const NEBULA = {
  M42: [18.5, 30, 25], M8: [20.5, 45, 30], M20: [21.3, 20, 20], M16: [21.8, 30, 20], M17: [19.8, 15, 12],
  M1: [20.8, 6, 4], NGC7000: [22.8, 100, 60], NGC6992: [22.3, 60, 8], NGC6960: [22.6, 60, 6],
  NGC2237: [23.0, 70, 60], IC1805: [23.4, 60, 60], IC1848: [23.6, 60, 40], IC434: [23.8, 60, 10],
  NGC2024: [21.8, 25, 20], NGC1499: [23.6, 140, 35], IC5070: [23.3, 60, 50], IC1396: [23.8, 150, 120],
  NGC7635: [22.2, 14, 8], NGC6888: [22.6, 18, 12],
  M43: [20.3, 6, 5], M78: [20.8, 7, 5], NGC7023: [21.5, 10, 8], NGC1977: [21.5, 20, 12], NGC1333: [21.8, 8, 5], B33: [24.6, 6, 4],
  NGC281: [22.5, 30, 25], NGC2264: [23.3, 60, 30], IC405: [23.3, 30, 20], IC410: [23.2, 30, 25],
  IC443: [23.8, 40, 6], NGC2174: [22.8, 30, 25], NGC2359: [21.8, 9, 6], NGC7380: [23.0, 20, 18],
  IC5146: [22.8, 10, 10], IC2177: [23.3, 100, 25],
  IC2118: [24.2, 150, 50], NGC2170: [22.5, 4, 3], IC59: [23.8, 10, 5], NGC1579: [21.3, 7, 6],
  NGC7129: [22.0, 4, 3], NGC7822: [23.8, 60, 20], IC417: [23.5, 13, 10], NGC1491: [21.8, 6, 5], NGC6820: [23.0, 30, 20],
}

// How rewarding the view is, 1-5. Anything not listed is 2.
export const REWARD = {
  M31: 5, M42: 5, M45: 5, M13: 5, M57: 4, M27: 5, M51: 4, M81: 4, M8: 5, M17: 5, M22: 5, M5: 5, M3: 4,
  M92: 4, M15: 4, M2: 3, M11: 5, M35: 4, M37: 4, NGC869: 5, NGC7789: 4, M104: 4, NGC253: 4, NGC4565: 4,
  NGC6992: 4, NGC6960: 4, M20: 4, M16: 3, NGC2392: 4, NGC6543: 4, NGC7293: 3, M97: 3, M33: 3, M63: 3, M64: 3,
  NGC891: 3, NGC7331: 3, NGC4631: 3, NGC7000: 3, M1: 3, M65: 3, M76: 3,
  M44: 5, M4: 4, M6: 4, M7: 4, M10: 4, M24: 4, M41: 4, M46: 4, M82: 4,
  M12: 3, M19: 3, M23: 3, M25: 3, M28: 3, M34: 3, M36: 3, M38: 3, M43: 3, M47: 3, M48: 3, M50: 3, M52: 3,
  M53: 3, M55: 3, M62: 3, M66: 3, M67: 3, M71: 3, M80: 3, M83: 3, M84: 3, M86: 3, M87: 3, M93: 3, M94: 3, M103: 3,
  M40: 1, M73: 1,
}

// What to look for.
export const NOTES = {
  M31: 'A bright core and a long faint glow; look for its two small companions and a dust lane.',
  M42: 'The Trapezium, the dark "fish mouth" and the curved wings.',
  M45: 'Use your lowest power. The blue stars are the show; the nebulosity is very subtle.',
  M13: 'A granular ball that breaks into stars at higher power.',
  M57: 'A small smoke ring. Higher power shows the dark centre.',
  M27: 'An apple core or dumbbell shape.',
  M51: 'Two fuzzy cores; spiral arms need aperture and a dark sky.',
  M104: 'A small spindle with a dark lane.',
  NGC4565: 'A thin needle of light with a central bulge.',
  NGC6992: 'A faint curved streak; it needs an OIII or UHC filter and a wide field.',
  NGC6960: 'A faint streak past the star 52 Cygni; use a filter.',
  NGC7000: 'Sweep for the "Gulf of Mexico" edge with your widest field and a filter.',
  M1: 'An even oval smudge with no detail in small telescopes.',
  NGC869: 'The Double Cluster: two rich knots of stars with a few orange ones.',
  M11: 'A dense fan of faint stars with one brighter one.',
  B33: 'The Horsehead: a famous test object, very hard to see.',
  NGC2392: 'Bright central star in a small blue-grey disc; take high power.',
  NGC6543: 'A small blue-green disc; take high power.',
  M44: 'A wide swarm of stars; use your lowest power.',
  M4: 'A loose globular next to Antares, with a faint bar of stars across the middle.',
  M6: 'Stars in the shape of a butterfly, with one orange one.',
  M7: 'A bright, wide cluster; best with your lowest power.',
  M24: 'A bright patch of the Milky Way, full of faint stars.',
  M32: 'A small round companion of the Andromeda Galaxy, almost star-like.',
  M110: 'The larger, fainter companion of the Andromeda Galaxy.',
  M46: 'A rich cluster; look for the small planetary nebula NGC 2438 in front of it.',
  M66: 'One of three galaxies together, the Leo Triplet, with M65 and NGC 3628.',
  M82: 'A thin bright streak with dark mottling, next to M81.',
  M86: 'Part of Markarian’s Chain, a curve of galaxies that shares the field with M84.',
  M102: 'Messier’s 102nd object is uncertain; NGC 5866 is the usual choice.',
  M40: 'Just a faint double star, listed by mistake.',
  M73: 'A tiny group of four stars.',
}
