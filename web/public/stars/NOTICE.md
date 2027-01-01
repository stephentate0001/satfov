# Star chart data

Made by `scripts/build_chart_data.py`.

## Stars (`*.dat`, `colour/`, `info/`, `names.json`, `faintnames.json`, `spect.json`)

From **AT-HYG v3.2** by David Nash (astronexus),
<https://github.com/astronexus/ATHYG-Database>, licensed under
**CC BY-SA 4.0** (<https://creativecommons.org/licenses/by-sa/4.0/>). Changes:
stars to magnitude 11 only; positions, magnitudes, B-V colours, distances,
spectral types, names and HD, HIP and Tycho numbers repacked and rounded. These
files are shared under the same licence. AT-HYG draws on
Tycho-2, Hipparcos (Credit: ESA), Gaia DR3 (Credit: ESA/Gaia/DPAC) and others.

## Constellations and Milky Way (`constellations.json`, `milkyway.json`)

From **d3-celestial**, <https://github.com/ofrohn/d3-celestial>, repacked; the
Milky Way outlines are thinned.

## Double stars (`doubles.json`)

From the **Washington Double Star Catalog** maintained at the U.S. Naval
Observatory, copy at <https://www.astro.gsu.edu/wds/>. One pair per system,
brighter star to magnitude 8, companion to magnitude 10.

## Variable stars (`variables.json`)

From the **General Catalogue of Variable Stars** (Samus et al. 2017, Astronomy
Reports 61, 80), copy at NASA's HEASARC, <https://heasarc.gsfc.nasa.gov/>.
Stars to magnitude 8 at their brightest that vary by 0.4 magnitude or more.

```
Copyright (c) 2015, Olaf Frohn
All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```
