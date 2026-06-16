const DEG_TO_RAD = Math.PI / 180
const RAD_TO_DEG = 180 / Math.PI
const EARTH_RADIUS_NM = 3440.065
const KNOTS_TO_NM_PER_SEC = 1 / 3600

const DEFAULT_CONFIG = {
  tcpaThresholdMin: 15,
  cpaThresholdNM: 0.5,
  sogMinFilter: 0.5,
  proximityPreFilterNM: 3,
  maxAlerts: 200,
  computeIntervalMs: 3000,
}

class CpaEngine {
  constructor(config = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config }
    this.alerts = new Map()
    this.alertHistory = new Map()
    this.computeTimer = null
    this.vesselSource = null
    this.listener = null
  }

  start(vesselSource) {
    this.vesselSource = vesselSource
    this.computeTimer = setInterval(() => this.compute(), this.config.computeIntervalMs)
    console.log(`[CPA] Engine started | TCPA<${this.config.tcpaThresholdMin}min | CPA<${this.config.cpaThresholdNM}NM | interval=${this.config.computeIntervalMs}ms`)
  }

  stop() {
    if (this.computeTimer) {
      clearInterval(this.computeTimer)
      this.computeTimer = null
    }
    if (this.listener) {
      this.listener()
      this.listener = null
    }
    console.log('[CPA] Engine stopped')
  }

  compute() {
    if (!this.vesselSource) return

    const vessels = this._getMovingVessels()
    if (vessels.length < 2) {
      this.alerts.clear()
      return
    }

    const startTime = Date.now()
    const newAlerts = new Map()
    const tcpaLimitSec = this.config.tcpaThresholdMin * 60

    for (let i = 0; i < vessels.length; i++) {
      for (let j = i + 1; j < vessels.length; j++) {
        const a = vessels[i]
        const b = vessels[j]

        const distNM = this._haversineNM(a.latitude, a.longitude, b.latitude, b.longitude)
        if (distNM > this.config.proximityPreFilterNM) continue

        const cpa = this._computeCPA(a, b)
        if (!cpa) continue

        if (cpa.tcpa >= 0 && cpa.tcpa <= tcpaLimitSec && cpa.cpa <= this.config.cpaThresholdNM) {
          const key = this._alertKey(a.mmsi, b.mmsi)
          const severity = this._classifySeverity(cpa.cpa, cpa.tcpa)

          newAlerts.set(key, {
            mmsiA: a.mmsi,
            mmsiB: b.mmsi,
            posA: [a.longitude, a.latitude],
            posB: [b.longitude, b.latitude],
            sogA: a.sog,
            sogB: b.sog,
            cogA: a.cog,
            cogB: b.cog,
            cpa: cpa.cpa,
            tcpa: cpa.tcpa,
            tcpaMin: cpa.tcpa / 60,
            cpaPoint: cpa.cpaPoint,
            collisionPoint: cpa.collisionPoint,
            severity,
            timestamp: Date.now(),
          })
        }
      }
    }

    for (const [key, alert] of newAlerts) {
      const prev = this.alerts.get(key)
      if (prev) {
        alert.firstSeen = prev.firstSeen
        alert.escalated = alert.severity !== prev.severity
      } else {
        alert.firstSeen = Date.now()
        alert.escalated = false
      }
    }

    this.alerts = newAlerts

    const elapsed = Date.now() - startTime
    if (elapsed > 100) {
      console.warn(`[CPA] Slow computation: ${elapsed}ms, ${vessels.length} vessels, ${newAlerts.size} alerts`)
    }
  }

  _getMovingVessels() {
    if (!this.vesselSource) return []

    let entries
    if (this.vesselSource instanceof Map) {
      entries = this.vesselSource.values()
    } else if (typeof this.vesselSource.getAll === 'function') {
      entries = this.vesselSource.getAll()
    } else if (typeof this.vesselSource.get === 'function') {
      const stats = this.vesselSource.getStats()
      const vessels = []
      for (let i = 0; i < Math.min(stats.totalEntries, 10000); i++) {
        const v = this.vesselSource.get(i)
        if (v) vessels.push(v)
      }
      entries = vessels
    } else {
      return []
    }

    const result = []
    const sogMin = this.config.sogMinFilter
    const now = Date.now()
    const maxAge = 10 * 60 * 1000

    for (const v of entries) {
      if (!v.sog || v.sog < sogMin) continue
      if (v.cog === null || v.cog === undefined) continue
      if (now - (v.updatedAt || v.timestamp || 0) > maxAge) continue
      result.push(v)
    }

    return result
  }

  _computeCPA(a, b) {
    const vxA = a.sog * Math.sin(a.cog * DEG_TO_RAD) * KNOTS_TO_NM_PER_SEC
    const vyA = a.sog * Math.cos(a.cog * DEG_TO_RAD) * KNOTS_TO_NM_PER_SEC
    const vxB = b.sog * Math.sin(b.cog * DEG_TO_RAD) * KNOTS_TO_NM_PER_SEC
    const vyB = b.sog * Math.cos(b.cog * DEG_TO_RAD) * KNOTS_TO_NM_PER_SEC

    const dvx = vxB - vxA
    const dvy = vyB - vyA

    const dvSq = dvx * dvx + dvy * dvy
    if (dvSq < 1e-12) return null

    const relLon = (b.longitude - a.longitude) * Math.cos((a.latitude + b.latitude) / 2 * DEG_TO_RAD) * 60
    const relLat = (b.latitude - a.latitude) * 60

    const tcpa = -(relLon * dvx + relLat * dvy) / dvSq

    const cpaLon = relLon + dvx * tcpa
    const cpaLat = relLat + dvy * tcpa
    const cpa = Math.sqrt(cpaLon * cpaLon + cpaLat * cpaLat)

    let cpaPoint = null
    let collisionPoint = null

    if (tcpa >= 0) {
      const midA_lon = a.longitude + vxA * tcpa / 60 / Math.cos(a.latitude * DEG_TO_RAD)
      const midA_lat = a.latitude + vyA * tcpa / 60
      const midB_lon = b.longitude + vxB * tcpa / 60 / Math.cos(b.latitude * DEG_TO_RAD)
      const midB_lat = b.latitude + vyB * tcpa / 60

      cpaPoint = [
        (midA_lon + midB_lon) / 2,
        (midA_lat + midB_lat) / 2,
      ]

      collisionPoint = cpaPoint
    }

    return { cpa, tcpa, cpaPoint, collisionPoint }
  }

  _haversineNM(lat1, lon1, lat2, lon2) {
    const dLat = (lat2 - lat1) * DEG_TO_RAD
    const dLon = (lon2 - lon1) * DEG_TO_RAD
    const a = Math.sin(dLat / 2) ** 2 +
              Math.cos(lat1 * DEG_TO_RAD) * Math.cos(lat2 * DEG_TO_RAD) *
              Math.sin(dLon / 2) ** 2
    return 2 * EARTH_RADIUS_NM * Math.asin(Math.sqrt(a))
  }

  _classifySeverity(cpa, tcpaSec) {
    const tcpaMin = tcpaSec / 60
    if (cpa < 0.1 && tcpaMin < 5) return 'critical'
    if (cpa < 0.25 && tcpaMin < 10) return 'danger'
    return 'warning'
  }

  _alertKey(mmsiA, mmsiB) {
    return mmsiA < mmsiB ? `${mmsiA}-${mmsiB}` : `${mmsiB}-${mmsiA}`
  }

  getAlerts() {
    return Array.from(this.alerts.values())
      .sort((a, b) => {
        const sev = { critical: 0, danger: 1, warning: 2 }
        return (sev[a.severity] || 3) - (sev[b.severity] || 3)
      })
      .slice(0, this.config.maxAlerts)
  }

  getStats() {
    let critical = 0, danger = 0, warning = 0
    for (const a of this.alerts.values()) {
      if (a.severity === 'critical') critical++
      else if (a.severity === 'danger') danger++
      else warning++
    }
    return {
      totalAlerts: this.alerts.size,
      critical,
      danger,
      warning,
      tcpaThreshold: this.config.tcpaThresholdMin,
      cpaThreshold: this.config.cpaThresholdNM,
    }
  }

  updateConfig(newConfig) {
    Object.assign(this.config, newConfig)
    console.log('[CPA] Config updated:', newConfig)
  }
}

export { CpaEngine }
