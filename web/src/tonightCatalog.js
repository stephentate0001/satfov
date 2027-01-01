// Imaging targets for "Tonight's Targets". Positions come from OpenNGC
// (targets.json); this file adds what OpenNGC cannot say. The popularity tiers
// and emission strengths are editorial judgements, not measurements.
//
// Entry: name, kind, [Ha, OIII, SII] strength 0-3 (nebulae), size in arcmin
// where OpenNGC's figure covers only part of the object.

const rows = (tier, list) => list.map(([name, kind, lines = [0, 0, 0], size]) => ({ name, tier, kind, lines, size }))

// What the targets pages can be narrowed to.
export const GROUPS = [['all', 'All'], ['galaxy', 'Galaxies'], ['nebula', 'Nebulae'], ['cluster', 'Clusters']]
const STAR_GROUPS = ['globular', 'open', 'double', 'asterism']
export const groupOf = (kind) => (kind === 'galaxy' ? 'galaxy' : STAR_GROUPS.includes(kind) ? 'cluster' : 'nebula')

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
  // The rest of Messier's list, so that every one of the 110 turns up in its season.
  ...rows('common', [['M44', 'open'], ['M66', 'galaxy'], ['M82', 'galaxy'], ['M110', 'galaxy']]),
  ...rows('less', [
    ['M32', 'galaxy'], ['M49', 'galaxy'], ['M58', 'galaxy'], ['M59', 'galaxy'], ['M60', 'galaxy'], ['M61', 'galaxy'],
    ['M83', 'galaxy'], ['M84', 'galaxy'], ['M85', 'galaxy'], ['M86', 'galaxy'], ['M87', 'galaxy'], ['M88', 'galaxy'],
    ['M89', 'galaxy'], ['M90', 'galaxy'], ['M91', 'galaxy'], ['M94', 'galaxy'], ['M95', 'galaxy'], ['M96', 'galaxy'],
    ['M98', 'galaxy'], ['M99', 'galaxy'], ['M100', 'galaxy'], ['M102', 'galaxy'], ['M105', 'galaxy'],
    ['M108', 'galaxy'], ['M109', 'galaxy'],
    ['M4', 'globular'], ['M9', 'globular'], ['M10', 'globular'], ['M12', 'globular'], ['M14', 'globular'],
    ['M19', 'globular'], ['M28', 'globular'], ['M30', 'globular'], ['M53', 'globular'], ['M54', 'globular'],
    ['M55', 'globular'], ['M56', 'globular'], ['M62', 'globular'], ['M68', 'globular'], ['M69', 'globular'],
    ['M70', 'globular'], ['M71', 'globular'], ['M72', 'globular'], ['M75', 'globular'], ['M79', 'globular'],
    ['M80', 'globular'], ['M107', 'globular'],
    ['M6', 'open'], ['M7', 'open'], ['M18', 'open'], ['M21', 'open'], ['M23', 'open'], ['M24', 'open'], ['M25', 'open'],
    ['M26', 'open'], ['M29', 'open'], ['M34', 'open'], ['M36', 'open'], ['M38', 'open'], ['M39', 'open'], ['M41', 'open'],
    ['M46', 'open'], ['M47', 'open'], ['M48', 'open'], ['M50', 'open'], ['M52', 'open'], ['M67', 'open'], ['M93', 'open'],
    ['M103', 'open'],
    ['M43', 'emission', [3, 1, 1]],
  ]),
  ...rows('rare', [['M40', 'double', , 1], ['M73', 'asterism', , 3]]),
]
