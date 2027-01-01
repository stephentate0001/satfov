// Imaging targets for "Tonight's Targets". Positions come from OpenNGC
// (targets.json); this file adds what OpenNGC cannot say. The popularity tiers
// and emission strengths are editorial judgements, not measurements.
//
// Entry: name, kind, [Ha, OIII, SII] strength 0-3 (nebulae), size in arcmin
// where OpenNGC's figure covers only part of the object.

const rows = (tier, list) => list.map(([name, kind, lines = [0, 0, 0], size]) => ({ name, tier, kind, lines, size }))

// What the targets pages can be narrowed to.
export const GROUPS = [['all', 'All'], ['galaxy', 'Galaxies'], ['nebula', 'Nebulae'], ['cluster', 'Clusters']]
export const groupOf = (kind) =>
  (kind === 'galaxy' ? 'galaxy' : kind === 'globular' || kind === 'open' ? 'cluster' : 'nebula')

export const CATALOG = [
  ...rows('common', [
    ['M31', 'galaxy', , 178], ['M42', 'emission', [3, 3, 2], 85], ['M45', 'reflection', , 110], ['M33', 'galaxy'],
    ['M51', 'galaxy'], ['M81', 'galaxy'], ['M101', 'galaxy'], ['M13', 'globular'],
    ['M27', 'planetary', [3, 3, 1]], ['M57', 'planetary', [3, 3, 1]], ['M8', 'emission', [3, 2, 2], 90],
    ['M20', 'emission', [3, 1, 1]], ['M16', 'emission', [3, 2, 2], 35], ['M17', 'emission', [3, 2, 2], 20],
    ['M1', 'remnant', [2, 2, 2]], ['M104', 'galaxy'], ['M63', 'galaxy'], ['M106', 'galaxy'],
    ['NGC7000', 'emission', [3, 1, 2], 120], ['NGC6992', 'remnant', [3, 3, 2], 60], ['NGC6960', 'remnant', [3, 3, 2], 70],
    ['NGC2237', 'emission', [3, 2, 2], 80], ['IC1805', 'emission', [3, 2, 2], 100], ['IC1848', 'emission', [3, 2, 2], 100],
    ['IC434', 'emission', [3, 0, 1], 60], ['NGC2024', 'emission', [2, 0, 1]], ['NGC1499', 'emission', [3, 0, 2], 160],
    ['IC5070', 'emission', [3, 1, 2], 60], ['IC1396', 'emission', [3, 2, 2], 170], ['NGC7635', 'emission', [3, 2, 2]],
    ['NGC6888', 'emission', [3, 3, 1]],
  ]),
  ...rows('less', [
    ['M64', 'galaxy'], ['M65', 'galaxy'], ['M74', 'galaxy'], ['M77', 'galaxy'], ['NGC891', 'galaxy'],
    ['NGC7331', 'galaxy'], ['NGC4565', 'galaxy'], ['NGC253', 'galaxy'], ['NGC2403', 'galaxy'], ['NGC6946', 'galaxy'],
    ['IC342', 'galaxy'], ['NGC2903', 'galaxy'], ['NGC4631', 'galaxy'],
    ['M35', 'open'], ['M37', 'open'], ['M11', 'open'], ['NGC869', 'open', , 60], ['NGC7789', 'open'],
    ['M22', 'globular'], ['M5', 'globular'], ['M3', 'globular'], ['M92', 'globular'], ['M15', 'globular'], ['M2', 'globular'],
    ['M78', 'reflection', , 8], ['NGC7023', 'reflection', , 18], ['NGC1977', 'reflection', , 20], ['NGC1333', 'reflection'],
    ['B33', 'dark', [2, 0, 1], 60],
    ['M97', 'planetary', [2, 3, 0]], ['M76', 'planetary', [3, 3, 1], 3], ['NGC7293', 'planetary', [3, 3, 1]],
    ['NGC2392', 'planetary', [2, 3, 0]], ['NGC6543', 'planetary', [3, 3, 1]],
    ['NGC281', 'emission', [3, 2, 2]], ['NGC2264', 'emission', [3, 1, 1], 60], ['IC405', 'emission', [3, 0, 2], 35],
    ['IC410', 'emission', [3, 2, 2]], ['IC443', 'remnant', [3, 1, 3]], ['NGC2174', 'emission', [3, 1, 2]],
    ['NGC2359', 'emission', [2, 3, 1]], ['NGC7380', 'emission', [3, 2, 2]], ['IC5146', 'emission', [2, 0, 1]],
    ['IC2177', 'emission', [3, 1, 2], 120],
  ]),
  ...rows('rare', [
    ['IC2118', 'reflection', , 180], ['NGC2170', 'reflection', , 20], ['IC59', 'reflection'], ['NGC1579', 'reflection'],
    ['NGC7129', 'reflection', , 8], ['NGC7822', 'emission', [3, 1, 2], 60], ['IC417', 'emission', [2, 0, 2]],
    ['NGC1491', 'emission', [3, 2, 1]], ['NGC6820', 'emission', [3, 1, 2], 40],
    ['NGC40', 'planetary', [3, 1, 1]], ['NGC246', 'planetary', [1, 3, 0]], ['NGC1514', 'planetary', [1, 3, 0]],
    ['NGC1501', 'planetary', [1, 3, 0]], ['NGC2371', 'planetary', [2, 3, 0]], ['NGC6781', 'planetary', [3, 2, 1]],
    ['NGC7008', 'planetary', [2, 3, 0]],
    ['NGC925', 'galaxy'], ['NGC1023', 'galaxy'], ['NGC1055', 'galaxy'], ['NGC2683', 'galaxy'], ['NGC3344', 'galaxy'],
    ['NGC4236', 'galaxy'], ['NGC4395', 'galaxy', , 13], ['NGC5907', 'galaxy'], ['NGC772', 'galaxy'],
    ['NGC1232', 'galaxy'], ['NGC7479', 'galaxy'], ['IC10', 'galaxy'], ['NGC6822', 'galaxy'], ['IC1613', 'galaxy'],
    ['IC2574', 'galaxy'], ['NGC1560', 'galaxy'], ['NGC7640', 'galaxy'], ['NGC1961', 'galaxy'], ['NGC2146', 'galaxy'],
  ]),
]
