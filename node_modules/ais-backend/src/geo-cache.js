class GeoCache {
  constructor(options = {}) {
    this.ttl = options.ttl || 300000
    this.maxEntries = options.maxEntries || 100000
    this.positions = new Map()
    this.geoIndex = new Map()
    this.hitCount = 0
    this.missCount = 0
    this.statsSamples = []
  }

  _getGeoHashKey(lon, lat, precision = 4) {
    return this._encodeGeoHash(lon, lat, precision)
  }

  _encodeGeoHash(lon, lat, precision) {
    const bits = [16, 8, 4, 2, 1]
    const base32 = '0123456789bcdefghjkmnpqrstuvwxyz'
    let geohash = ''
    let bit = 0
    let ch = 0
    let even = true
    let lonMin = -180, lonMax = 180
    let latMin = -90, latMax = 90

    while (geohash.length < precision) {
      if (even) {
        const mid = (lonMin + lonMax) / 2
        if (lon >= mid) {
          ch |= bits[bit]
          lonMin = mid
        } else {
          lonMax = mid
        }
      } else {
        const mid = (latMin + latMax) / 2
        if (lat >= mid) {
          ch |= bits[bit]
          latMin = mid
        } else {
          latMax = mid
        }
      }
      even = !even
      if (bit < 4) {
        bit++
      } else {
        geohash += base32[ch]
        bit = 0
        ch = 0
      }
    }
    return geohash
  }

  _getNeighborGeoHashes(centerHash) {
    const neighbors = []
    const precision = centerHash.length
    const base32 = '0123456789bcdefghjkmnpqrstuvwxyz'
    const chars = centerHash.split('')
    
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        if (di === 0 && dj === 0) {
          neighbors.push(centerHash)
          continue
        }
        const newChars = [...chars]
        let carryI = di
        let carryJ = dj
        for (let i = precision - 1; i >= 0 && (carryI !== 0 || carryJ !== 0); i--) {
          const idx = base32.indexOf(newChars[i])
          let row = Math.floor(idx / 8)
          let col = idx % 8
          
          const isEvenBit = (precision - 1 - i) % 2 === 0
          
          if (isEvenBit) {
            col += carryI
            carryI = 0
            if (col < 0) { col = 7; carryI = -1 }
            if (col > 7) { col = 0; carryI = 1 }
          } else {
            row += carryJ
            carryJ = 0
            if (row < 0) { row = 3; carryJ = -1 }
            if (row > 3) { row = 0; carryJ = 1 }
          }
          
          newChars[i] = base32[row * 8 + col]
        }
        
        if (carryI === 0 && carryJ === 0) {
          neighbors.push(newChars.join(''))
        }
      }
    }
    
    return [...new Set(neighbors)]
  }

  upsert(position) {
    const { mmsi, longitude, latitude } = position
    const key = this._getGeoHashKey(longitude, latitude, 5)
    const prev = this.positions.get(mmsi)
    if (prev && prev.geoKey !== key) {
      const prevBucket = this.geoIndex.get(prev.geoKey)
      if (prevBucket) {
        prevBucket.delete(mmsi)
        if (prevBucket.size === 0) {
          this.geoIndex.delete(prev.geoKey)
        }
      }
    }

    if (!this.geoIndex.has(key)) {
      this.geoIndex.set(key, new Set())
    }
    this.geoIndex.get(key).add(mmsi)

    this.positions.set(mmsi, {
      ...position,
      geoKey: key,
      updatedAt: Date.now(),
    })

    if (this.positions.size > this.maxEntries) {
      this._evictOld()
    }
  }

  _evictOld() {
    const now = Date.now()
    const toDelete = []
    for (const [mmsi, pos] of this.positions) {
      if (now - pos.updatedAt > this.ttl) {
        toDelete.push(mmsi)
      }
      if (toDelete.length > 1000) break
    }
    if (toDelete.length === 0) {
      const sorted = [...this.positions.entries()]
        .sort((a, b) => a[1].updatedAt - b[1].updatedAt)
        .slice(0, 1000)
      for (const [mmsi] of sorted) {
        toDelete.push(mmsi)
      }
    }
    for (const mmsi of toDelete) {
      this.delete(mmsi)
    }
  }

  delete(mmsi) {
    const pos = this.positions.get(mmsi)
    if (pos) {
      const bucket = this.geoIndex.get(pos.geoKey)
      if (bucket) {
        bucket.delete(mmsi)
        if (bucket.size === 0) {
          this.geoIndex.delete(pos.geoKey)
        }
      }
      this.positions.delete(mmsi)
    }
  }

  get(mmsi) {
    const pos = this.positions.get(mmsi)
    if (!pos) return null
    if (Date.now() - pos.updatedAt > this.ttl) {
      this.delete(mmsi)
      return null
    }
    return pos
  }

  getInBounds(west, south, east, north) {
    const startTime = Date.now()
    const results = []
    const latSpan = north - south
    const lonSpan = east - west

    const STORAGE_PRECISION = 5
    const GEOHASH_LAT_DEG = 0.15
    const GEOHASH_LON_DEG = 0.3
    const latSteps = Math.ceil(latSpan / GEOHASH_LAT_DEG)
    const lonSteps = Math.ceil(lonSpan / GEOHASH_LON_DEG)
    const useGeoHash = latSteps <= 3 && lonSteps <= 3
    let checkedCount = 0

    if (useGeoHash) {
      const centerLon = (west + east) / 2
      const centerLat = (south + north) / 2
      const centerHash = this._getGeoHashKey(centerLon, centerLat, STORAGE_PRECISION)
      const neighborHashes = this._getNeighborGeoHashes(centerHash)

      for (const hash of neighborHashes) {
        const bucket = this.geoIndex.get(hash)
        if (!bucket) continue
        for (const mmsi of bucket) {
          const pos = this.positions.get(mmsi)
          if (!pos) continue
          checkedCount++
          if (pos.longitude >= west && pos.longitude <= east &&
              pos.latitude >= south && pos.latitude <= north) {
            results.push(pos)
          }
        }
      }
    } else {
      for (const pos of this.positions.values()) {
        checkedCount++
        if (pos.longitude >= west && pos.longitude <= east &&
            pos.latitude >= south && pos.latitude <= north) {
          results.push(pos)
        }
      }
    }

    const elapsed = Date.now() - startTime
    this._recordStats(elapsed, results.length, 'bounds')
    return { results, count: results.length, checked: checkedCount, elapsed, method: useGeoHash ? 'geohash' : 'fullscan' }
  }

  getInPolygon(polygonCoords) {
    const startTime = Date.now()
    const results = []

    const lons = polygonCoords.map(p => p[0])
    const lats = polygonCoords.map(p => p[1])
    const west = Math.min(...lons)
    const east = Math.max(...lons)
    const south = Math.min(...lats)
    const north = Math.max(...lats)

    const boundsResult = this.getInBounds(west, south, east, north)
    let checked = 0

    for (const pos of boundsResult.results) {
      checked++
      if (this._pointInPolygon(pos.longitude, pos.latitude, polygonCoords)) {
        results.push(pos)
      }
    }

    const elapsed = Date.now() - startTime
    this._recordStats(elapsed, results.length, 'polygon')
    return { results, count: results.length, checked, elapsed }
  }

  getInRadius(centerLon, centerLat, radiusMeters) {
    const startTime = Date.now()
    const results = []

    const latDelta = radiusMeters / 110540
    const lonDelta = radiusMeters / (111320 * Math.cos(centerLat * Math.PI / 180))
    const west = centerLon - lonDelta
    const east = centerLon + lonDelta
    const south = centerLat - latDelta
    const north = centerLat + latDelta

    const boundsResult = this.getInBounds(west, south, east, north)

    const radiusSq = radiusMeters * radiusMeters
    let checked = 0
    for (const pos of boundsResult.results) {
      checked++
      const dist = this._haversineDistance(centerLon, centerLat, pos.longitude, pos.latitude)
      if (dist <= radiusMeters) {
        results.push({ ...pos, distance: dist })
      }
    }

    results.sort((a, b) => a.distance - b.distance)
    const elapsed = Date.now() - startTime
    this._recordStats(elapsed, results.length, 'radius')
    return { results, count: results.length, checked, elapsed }
  }

  _getPrecisionForSpan(latSpan, lonSpan) {
    const maxSpan = Math.max(latSpan, lonSpan)
    if (maxSpan > 40) return 1
    if (maxSpan > 20) return 2
    if (maxSpan > 5) return 3
    if (maxSpan > 1) return 4
    if (maxSpan > 0.2) return 5
    if (maxSpan > 0.05) return 6
    return 7
  }

  _pointInPolygon(lon, lat, polygon) {
    let inside = false
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const xi = polygon[i][0], yi = polygon[i][1]
      const xj = polygon[j][0], yj = polygon[j][1]
      
      if (((yi > lat) !== (yj > lat)) &&
          (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) {
        inside = !inside
      }
    }
    return inside
  }

  _haversineDistance(lon1, lat1, lon2, lat2) {
    const R = 6371000
    const dLat = (lat2 - lat1) * Math.PI / 180
    const dLon = (lon2 - lon1) * Math.PI / 180
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2)
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
    return R * c
  }

  getAll() {
    return Array.from(this.positions.values())
  }

  get size() {
    return this.positions.size
  }

  _recordStats(elapsed, count, type) {
    if (elapsed > 50) {
      console.warn(`[GeoCache] Slow ${type} query: ${elapsed}ms, ${count} results, ${this.positions.size} total`)
    }
    this.statsSamples.push({ elapsed, count, type, time: Date.now() })
    if (this.statsSamples.length > 1000) {
      this.statsSamples = this.statsSamples.slice(-500)
    }
  }

  getStats() {
    const recent = this.statsSamples.slice(-100)
    const avgLatency = recent.length > 0
      ? recent.reduce((sum, s) => sum + s.elapsed, 0) / recent.length
      : 0
    return {
      totalEntries: this.positions.size,
      geoBuckets: this.geoIndex.size,
      hits: this.hitCount,
      misses: this.missCount,
      avgLatencyMs: avgLatency.toFixed(2),
      ttl: this.ttl,
    }
  }

  cleanupExpired() {
    const now = Date.now()
    const expired = []
    for (const [mmsi, pos] of this.positions) {
      if (now - pos.updatedAt > this.ttl) {
        expired.push(mmsi)
      }
    }
    for (const mmsi of expired) {
      this.delete(mmsi)
    }
    return expired.length
  }
}

class RedisGeoCache extends GeoCache {
  constructor(redisClient, options = {}) {
    super(options)
    this.redis = redisClient
    this.geoKey = options.geoKey || 'ais:vessels'
    this.detailsHash = options.detailsHash || 'ais:vessel:details'
    this.useMemoryFallback = true
    this.connected = false
  }

  async connect() {
    try {
      await this.redis.ping()
      this.connected = true
      console.log('[Redis] Geo cache connected')
      return true
    } catch (err) {
      console.warn('[Redis] Connection failed, using memory-only geo cache:', err.message)
      this.connected = false
      return false
    }
  }

  async upsert(position) {
    super.upsert(position)
    if (!this.connected) return

    try {
      const member = JSON.stringify({
        mmsi: position.mmsi,
        sog: position.sog,
        cog: position.cog,
        heading: position.heading,
        navStatus: position.navStatus,
      })
      
      await this.redis.geoAdd(this.geoKey, {
        longitude: position.longitude,
        latitude: position.latitude,
        member,
      })
      await this.redis.hSet(this.detailsHash, position.mmsi, JSON.stringify({
        ...position,
        updatedAt: Date.now(),
      }))
      await this.redis.expire(this.detailsHash, this.ttl / 1000)
    } catch (err) {
      console.warn('[Redis] GeoAdd error:', err.message)
    }
  }

  async getInRadius(lon, lat, radiusMeters) {
    if (!this.connected) {
      return super.getInRadius(lon, lat, radiusMeters)
    }

    const startTime = Date.now()
    try {
      const results = await this.redis.geoSearch(
        this.geoKey,
        { longitude: lon, latitude: lat },
        { radius: radiusMeters, unit: 'm' },
        [
          'WITHCOORD',
          'WITHDIST',
          'ASC',
          'COUNT', 10000,
        ]
      )

      const vessels = results.map(r => ({
        mmsi: r.member,
        longitude: r.position.longitude,
        latitude: r.position.latitude,
        distance: r.distance * 1000,
      }))

      const elapsed = Date.now() - startTime
      this._recordStats(elapsed, vessels.length, 'radius-redis')
      return { results: vessels, count: vessels.length, elapsed }
    } catch (err) {
      console.warn('[Redis] GeoSearch error, falling back to memory:', err.message)
      return super.getInRadius(lon, lat, radiusMeters)
    }
  }

  async getInBounds(west, south, east, north) {
    if (!this.connected) {
      return super.getInBounds(west, south, east, north)
    }

    const centerLon = (west + east) / 2
    const centerLat = (south + north) / 2
    const halfLat = (north - south) * 110540 / 2
    const halfLon = (east - west) * 111320 * Math.cos(centerLat * Math.PI / 180) / 2
    const radius = Math.sqrt(halfLat * halfLat + halfLon * halfLon)

    const result = await this.getInRadius(centerLon, centerLat, radius)
    const filtered = result.results.filter(p =>
      p.longitude >= west && p.longitude <= east &&
      p.latitude >= south && p.latitude <= north
    )

    return { results: filtered, count: filtered.length, elapsed: result.elapsed }
  }

  async getInPolygon(polygonCoords) {
    if (!this.connected) {
      return super.getInPolygon(polygonCoords)
    }

    const lons = polygonCoords.map(p => p[0])
    const lats = polygonCoords.map(p => p[1])
    const west = Math.min(...lons)
    const east = Math.max(...lons)
    const south = Math.min(...lats)
    const north = Math.max(...lats)

    const boundsResult = await this.getInBounds(west, south, east, north)
    const results = boundsResult.results.filter(pos =>
      this._pointInPolygon(pos.longitude, pos.latitude, polygonCoords)
    )

    return { results, count: results.length, elapsed: boundsResult.elapsed }
  }

  async getStats() {
    const memoryStats = super.getStats()
    let redisInfo = {}
    if (this.connected) {
      try {
        const info = await this.redis.info()
        redisInfo = {
          connected: true,
          usedMemory: info.match(/used_memory:(\d+)/)?.[1] || 0,
          opsPerSec: info.match(/instantaneous_ops_per_sec:(\d+)/)?.[1] || 0,
        }
      } catch {}
    }
    return { ...memoryStats, redis: redisInfo }
  }
}

export { GeoCache, RedisGeoCache }
