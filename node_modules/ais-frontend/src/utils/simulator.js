const MMSI_PREFIXES = ['412', '413', '414', '415', '416', '417']
const VESSEL_NAMES = [
  '远洋和平', '中远海运', '东方明珠', '港通四海', '安澜号',
  '远征号', '天权号', '紫云号', '银河号', '星辰号',
  '鲲鹏号', '蛟龙号', '飞鸿号', '凌云号', '长征号',
]
const CHINA_CENTERS = [
  [121.47, 31.23], [122.02, 29.97], [113.55, 22.73],
  [114.02, 22.50], [117.70, 39.00], [120.35, 36.10],
]

function rand(min, max) {
  return min + Math.random() * (max - min)
}

function generateVessels(count = 500) {
  const vessels = []
  for (let i = 0; i < count; i++) {
    const center = CHINA_CENTERS[Math.floor(Math.random() * CHINA_CENTERS.length)]
    const prefix = MMSI_PREFIXES[Math.floor(Math.random() * MMSI_PREFIXES.length)]
    const mmsi = prefix + Math.floor(Math.random() * 1000000).toString().padStart(6, '0')
    vessels.push({
      mmsi,
      longitude: center[0] + rand(-0.8, 0.8),
      latitude: center[1] + rand(-0.5, 0.5),
      sog: rand(0, 18),
      cog: rand(0, 360),
      heading: Math.floor(rand(0, 360)),
      navStatus: Math.floor(rand(0, 16)),
      msgType: 1,
      timestamp: new Date().toISOString(),
      _cogRate: rand(-2, 2),
      _sogRate: rand(-0.5, 0.5),
    })
  }
  return vessels
}

function tickVessels(vessels) {
  for (const v of vessels) {
    v.cog += v._cogRate * 0.1
    v.sog += v._sogRate * 0.1
    if (v.sog < 0) { v.sog = 0; v._sogRate = Math.abs(v._sogRate) }
    if (v.sog > 25) { v.sog = 25; v._sogRate = -Math.abs(v._sogRate) }
    if (v.cog < 0) v.cog += 360
    if (v.cog >= 360) v.cog -= 360

    const cogRad = (v.cog * Math.PI) / 180
    const speedMps = v.sog * 0.514444
    v.longitude += (speedMps * Math.sin(cogRad)) / (111320 * Math.cos(v.latitude * Math.PI / 180))
    v.latitude += (speedMps * Math.cos(cogRad)) / 110540

    if (v.longitude < 108) { v.longitude = 108; v._cogRate = -v._cogRate }
    if (v.longitude > 125) { v.longitude = 125; v._cogRate = -v._cogRate }
    if (v.latitude < 18) { v.latitude = 18; v._cogRate = -v._cogRate }
    if (v.latitude > 42) { v.latitude = 42; v._cogRate = -v._cogRate }

    v.timestamp = new Date().toISOString()
  }
}

export { generateVessels, tickVessels }
