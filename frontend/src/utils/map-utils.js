const NAV_STATUS_COLORS = [
  '#00ff88', '#ffaa00', '#ff4444', '#ff8800',
  '#ffcc00', '#00aaff', '#ff0044', '#88ff00',
  '#00ffcc', '#4488ff', '#8844ff', '#888888',
  '#888888', '#888888', '#888888', '#ffffff',
]

function getVesselColor(navStatus) {
  return NAV_STATUS_COLORS[navStatus] || '#00ff88'
}

function getVesselSize(sog, zoom) {
  const baseSize = Math.max(2, Math.min(8, zoom - 2))
  if (sog > 12) return baseSize + 2
  if (sog > 3) return baseSize + 1
  return baseSize
}

function headingToArrow(headDeg, length = 0.003) {
  if (headDeg === null || headDeg === undefined) return null
  const rad = (headDeg * Math.PI) / 180
  const dx = length * Math.sin(rad)
  const dy = length * Math.cos(rad)
  return { dx, dy }
}

function formatCoordinate(deg, isLat) {
  const abs = Math.abs(deg)
  const d = Math.floor(abs)
  const m = Math.floor((abs - d) * 60)
  const s = ((abs - d) * 60 - m) * 60
  const dir = isLat
    ? (deg >= 0 ? 'N' : 'S')
    : (deg >= 0 ? 'E' : 'W')
  return `${d}°${m}'${s.toFixed(1)}"${dir}`
}

function formatSpeed(sog) {
  return `${sog.toFixed(1)} kn`
}

function formatTime(isoStr) {
  if (!isoStr) return '--'
  const d = new Date(isoStr)
  return d.toLocaleTimeString('zh-CN', { hour12: false })
}

export {
  getVesselColor,
  getVesselSize,
  headingToArrow,
  formatCoordinate,
  formatSpeed,
  formatTime,
}
