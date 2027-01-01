# Sharpless and Lynds nebulae

`nebulae.csv` is made by [scripts/build_nebulae.py](../../../scripts/build_nebulae.py)
from two published catalogues, downloaded 1 January 2027 from NASA's
**HEASARC**, <https://heasarc.gsfc.nasa.gov/>:

| Rows | Catalogue | HEASARC table |
| --- | --- | --- |
| 313 | **Sharpless**, "A Catalogue of H II Regions", S. Sharpless, *ApJS* **4**, 257 (1959) | `hiiregion` |
| 1125 | **Lynds Bright Nebulae (LBN)**, "Catalogue of Bright Nebulae", B. T. Lynds, *ApJS* **12**, 163 (1965) | `lbn` |

Both are also catalogues VII/20 and VII/9 at the CDS, Strasbourg.

Coordinates are J2000, as HEASARC serves them. Changes made here: the two were
joined into one file; names were written `Sh2-155` and `LBN552`; a constellation
was worked out for each from its position, using the IAU boundaries in
`web/public/stars/constellations.json`; and each row was checked against
OpenNGC, so one that the catalogue already holds under an NGC or IC number
carries that name in `same_as` rather than becoming a second copy of it.

The `common` column holds popular names in wide use, added here.

Neither catalogue gives a magnitude: `bright_class` is each one's own brightness
class, and the scales run opposite ways, so `scale` says which is meant.

- **Sharpless**: 1 faintest, 3 brightest.
- **Lynds**: 1 brightest, 6 faintest.

Nothing in the site turns these classes into a magnitude. Objects from these
catalogues are ranked for imaging by the rule of thumb for their type, as any
other unlisted object is, and the visual list says plainly that it cannot score
them.
