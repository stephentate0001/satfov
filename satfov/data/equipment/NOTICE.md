# Equipment data

`cameras.csv` was compiled on 2026-12-24 from manufacturers' own published
specifications. Each row's `source_url` is the page or manual the numbers
came from:

- ZWO: zwoastro.com product pages and ZWO manuals (i.zwoastro.com)
- QHYCCD: qhyccd.cn (QHYCCD's official site; qhyccd.com was unreachable
  from the network used)
- Player One: player-one-astronomy.com

No third-party equipment databases were used. Field-of-view calculations
use `width_px × pixel_um`; `sensor_w_mm`/`sensor_h_mm` are kept for
reference (some are computed, as noted per row).

Known quirks (see each row's `notes`):
- QHY533M/C: QHY publishes 3008×3028 (including masked pixels); the
  sensor's effective area is 3008×3008.
- QHY294M Pro is listed in 11.7 MP mode; ASI294MM Pro in 47 MP (bin1) mode.
- Duo/Air cameras: main imaging sensor only.

To add your own cameras, put a `cameras.csv` with the same header in
`~/.satfov/equipment/` (or pass `--equipment-dir`). Your rows take priority.
