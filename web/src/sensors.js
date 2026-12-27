// Well depth by sensor, so ZWO, QHY and other cameras with the same sensor
// share one entry. full: advertised electrons at the lowest gain (maker and
// retailer specifications, read Dec 2026). gain: the usual imaging gain, in the
// 0.1 dB units of ZWO's scale. These are not measurements of any one camera.
export const SENSORS = {
  'Sony IMX571': { full: 50000, gain: 100 },
  'Sony IMX455': { full: 51000, gain: 100 },
  'Sony IMX533': { full: 50000, gain: 100 },
  'Sony IMX585': { full: 40000, gain: 200 },
  'Sony IMX294': { full: 63700, gain: 120 },
  'Sony IMX492': { full: 66000, gain: 120 }, // binned 2x2, as usually used
  'Sony IMX183': { full: 15000, gain: 111 },
  'Sony IMX410': { full: 100000, gain: 140 },
  'Sony IMX071': { full: 46000, gain: 90 },
  'Panasonic MN34230ALJ': { full: 20000, gain: 139 },
}

// Electrons a pixel holds at the usual gain: each 6 dB of gain halves it.
export const usableWell = (sensor) => {
  const s = SENSORS[sensor]
  return s ? Math.round(s.full * 10 ** (-s.gain / 200)) : null
}
