import { WebSocketServer, WebSocket } from 'ws'
import { createServer } from 'http'
import { db } from './database.js'
import { GeoCache } from './geo-cache.js'
import { CpaEngine } from './cpa-engine.js'

const QUERY_RESULT_TTL = 2000
const GEO_CACHE_TTL = 60000
const MAX_CACHED_QUERIES = 1000

class RealtimeService {
  constructor() {
    this.wss = null
    this.httpServer = null
    this.clients = new Set()
    this.latestPositions = new Map()
    this.positionBuffer = []
    this.flushInterval = null
    this.BUFFER_FLUSH_MS = 500
    this.MAX_BUFFER_SIZE = 500

    this.geoCache = new GeoCache({ ttl: GEO_CACHE_TTL, maxEntries: 100000 })
    this.cpaEngine = new CpaEngine()
    this.queryCache = new Map()
    this.pendingQueries = new Map()
    this.cacheStats = { hits: 0, misses: 0, geoHits: 0, geoMisses: 0 }
    this.statsRefreshTimer = null
  }

  start(port) {
    this.httpServer = createServer((req, res) => {
      this.handleHttpRequest(req, res)
    })

    this.wss = new WebSocketServer({ server: this.httpServer })

    this.wss.on('connection', (ws) => {
      this.clients.add(ws)
      console.log(`[WS] Client connected. Total: ${this.clients.size}`)

      const snapshot = Array.from(this.latestPositions.values())
      if (snapshot.length > 0) {
        this.safeSend(ws, { type: 'snapshot', data: snapshot })
      }

      ws.on('close', () => {
        this.clients.delete(ws)
        console.log(`[WS] Client disconnected. Total: ${this.clients.size}`)
      })

      ws.on('error', () => {
        this.clients.delete(ws)
      })

      ws.on('message', (msg) => {
        try {
          const parsed = JSON.parse(msg.toString())
          this.handleClientMessage(ws, parsed)
        } catch {}
      })
    })

    this.flushInterval = setInterval(() => this.flushBuffer(), this.BUFFER_FLUSH_MS)

    setInterval(() => this.cleanupCache(), 30000)

    this.cpaEngine.start(this.geoCache.positions)
    this.cpaBroadcastInterval = setInterval(() => this.broadcastCollisionAlerts(), 3000)

    this.httpServer.listen(port, () => {
      console.log(`[WS+HTTP] Server listening on port ${port}`)
      console.log(`[Cache] Geo cache initialized with TTL ${GEO_CACHE_TTL / 1000}s`)
    })
  }

  broadcastPosition(pos) {
    this.latestPositions.set(pos.mmsi, pos)
    this.geoCache.upsert(pos)
    this.positionBuffer.push(pos)
    if (this.positionBuffer.length >= this.MAX_BUFFER_SIZE) {
      this.flushBuffer()
    }
  }

  flushBuffer() {
    if (this.positionBuffer.length === 0) return
    const data = this.positionBuffer
    this.positionBuffer = []
    const msg = JSON.stringify({ type: 'positions', data })

    for (const client of this.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(msg)
      }
    }
  }

  broadcastCollisionAlerts() {
    const alerts = this.cpaEngine.getAlerts()
    if (alerts.length === 0) return
    const msg = JSON.stringify({ type: 'collision-alerts', data: alerts })
    for (const client of this.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(msg)
      }
    }
  }

  handleClientMessage(ws, msg) {
    if (msg.type === 'ping') {
      this.safeSend(ws, { type: 'pong' })
    }
  }

  handleHttpRequest(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    res.setHeader('X-Powered-By', 'AIS Analytics')
    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }

    const url = new URL(req.url, `http://${req.headers.host}`)

    if (url.pathname === '/api/stats') {
      this._handleCachable(req, res, 'stats', async () => {
        const dbStats = await db.getStats()
        const geoStats = this.geoCache.getStats()
        const cpaStats = this.cpaEngine.getStats()
        return {
          ...dbStats,
          cacheStats: this.cacheStats,
          geoCacheStats: geoStats,
          cpaStats,
          inMemoryVessels: this.latestPositions.size,
        }
      }, 3000)
      return
    }

    if (url.pathname === '/api/vessels') {
      const west = parseFloat(url.searchParams.get('west') || '73')
      const south = parseFloat(url.searchParams.get('south') || '3')
      const east = parseFloat(url.searchParams.get('east') || '135')
      const north = parseFloat(url.searchParams.get('north') || '54')
      const forceDb = url.searchParams.get('forceDb') === 'true'

      const cacheKey = `vessels:${west.toFixed(2)}:${south.toFixed(2)}:${east.toFixed(2)}:${north.toFixed(2)}`

      this._handleCachable(req, res, cacheKey, async () => {
        if (!forceDb) {
          const geoResult = this.geoCache.getInBounds(west, south, east, north)
          if (geoResult.count > 0 || !db.connected) {
            this.cacheStats.geoHits++
            return geoResult.results.map(p => ({
              mmsi: p.mmsi,
              longitude: p.longitude,
              latitude: p.latitude,
              sog: p.sog,
              cog: p.cog,
              heading: p.heading,
              nav_status: p.navStatus,
              msg_type: p.msgType,
              received_at: p.timestamp,
            }))
          }
          this.cacheStats.geoMisses++
        }

        const dbResult = await db.getVesselsInBounds(west, south, east, north)
        for (const row of dbResult) {
          if (!this.geoCache.get(row.mmsi)) {
            this.geoCache.upsert({
              mmsi: row.mmsi,
              longitude: parseFloat(row.longitude),
              latitude: parseFloat(row.latitude),
              sog: parseFloat(row.sog),
              cog: parseFloat(row.cog),
              heading: row.heading ? parseInt(row.heading) : null,
              navStatus: parseInt(row.nav_status),
              msgType: parseInt(row.msg_type),
              timestamp: row.received_at,
            })
          }
        }
        return dbResult
      }, QUERY_RESULT_TTL)
      return
    }

    if (url.pathname === '/api/trajectory') {
      const mmsi = url.searchParams.get('mmsi')
      if (!mmsi) {
        res.writeHead(400)
        res.end('Missing mmsi parameter')
        return
      }
      const hours = parseInt(url.searchParams.get('hours') || '6')
      const cacheKey = `trajectory:${mmsi}:${hours}`

      this._handleCachable(req, res, cacheKey, async () => {
        return await db.getVesselTrajectory(mmsi, hours)
      }, 10000)
      return
    }

    if (url.pathname === '/api/port-vessels') {
      const portName = url.searchParams.get('port')
      if (!portName) {
        res.writeHead(400)
        res.end('Missing port parameter')
        return
      }
      const forceDb = url.searchParams.get('forceDb') === 'true'
      const cacheKey = `port:${portName}`

      this._handleCachable(req, res, cacheKey, async () => {
        if (!forceDb) {
          const geoResult = this.geoCache.getInBounds(
            this._getPortBounds(portName).west,
            this._getPortBounds(portName).south,
            this._getPortBounds(portName).east,
            this._getPortBounds(portName).north
          )
          if (geoResult.count > 0 || !db.connected) {
            this.cacheStats.geoHits++
            return geoResult.results.map(p => ({
              mmsi: p.mmsi,
              longitude: p.longitude,
              latitude: p.latitude,
              sog: p.sog,
              cog: p.cog,
              heading: p.heading,
              nav_status: p.navStatus,
              received_at: p.timestamp,
            }))
          }
          this.cacheStats.geoMisses++
        }
        return await db.getPortZoneVessels(portName)
      }, QUERY_RESULT_TTL)
      return
    }

    if (url.pathname === '/api/polygon-vessels') {
      let body = ''
      req.on('data', chunk => body += chunk)
      req.on('end', async () => {
        try {
          const data = JSON.parse(body || '{}')
          const polygon = data.polygon
          if (!polygon || !Array.isArray(polygon) || polygon.length < 3) {
            res.writeHead(400)
            res.end('Invalid polygon')
            return
          }

          const polyHash = polygon
            .map(([lon, lat]) => `${lon.toFixed(2)}_${lat.toFixed(2)}`)
            .join('|')
          const cacheKey = `polygon:${polyHash}`

          const startTime = Date.now()
          let checkedCount = 'N/A'
          const result = await this._getOrCompute(cacheKey, async () => {
            const geoResult = this.geoCache.getInPolygon(polygon)
            checkedCount = geoResult.checked
            if (geoResult.count > 0 || !db.connected) {
              this.cacheStats.geoHits++
              return geoResult.results.map(p => ({
                mmsi: p.mmsi,
                longitude: p.longitude,
                latitude: p.latitude,
                sog: p.sog,
                cog: p.cog,
                heading: p.heading,
                nav_status: p.navStatus,
                received_at: p.timestamp,
              }))
            }
            this.cacheStats.geoMisses++
            return await db.getVesselsInPolygon(polygon)
          }, QUERY_RESULT_TTL)

          const elapsed = Date.now() - startTime
          res.writeHead(200, {
            'Content-Type': 'application/json',
            'X-Cache': this._lastCacheStatus || 'miss',
            'X-Checked': String(checkedCount),
            'X-Response-Time': `${elapsed}ms`,
          })
          res.end(JSON.stringify(result))
        } catch (err) {
          res.writeHead(500)
          res.end(err.message)
        }
      })
      return
    }

    if (url.pathname === '/api/collision-alerts') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        alerts: this.cpaEngine.getAlerts(),
        stats: this.cpaEngine.getStats(),
      }))
      return
    }

    if (url.pathname === '/api/cache-stats') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        ...this.cacheStats,
        geoCache: this.geoCache.getStats(),
        queryCacheSize: this.queryCache.size,
        pendingQueries: this.pendingQueries.size,
      }))
      return
    }

    res.writeHead(404)
    res.end('Not found')
  }

  async _handleCachable(req, res, key, computeFn, ttl = 2000) {
    const startTime = Date.now()
    try {
      const result = await this._getOrCompute(key, computeFn, ttl)
      const elapsed = Date.now() - startTime
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'X-Cache': this._lastCacheStatus || 'miss',
        'X-Response-Time': `${elapsed}ms`,
      })
      res.end(JSON.stringify(result))
    } catch (err) {
      console.error('[HTTP] Error:', err.message)
      res.writeHead(500)
      res.end('Internal server error')
    }
  }

  async _getOrCompute(key, computeFn, ttl = 2000) {
    const cached = this.queryCache.get(key)
    if (cached && Date.now() - cached.time < ttl) {
      this.cacheStats.hits++
      this._lastCacheStatus = 'hit'
      return cached.value
    }

    const pending = this.pendingQueries.get(key)
    if (pending) {
      this._lastCacheStatus = 'coalesced'
      return pending
    }

    this.cacheStats.misses++
    this._lastCacheStatus = 'miss'

    const promise = computeFn().then(result => {
      this.queryCache.set(key, { value: result, time: Date.now() })
      if (this.queryCache.size > MAX_CACHED_QUERIES) {
        this._evictCache()
      }
      this.pendingQueries.delete(key)
      return result
    }).catch(err => {
      this.pendingQueries.delete(key)
      throw err
    })

    this.pendingQueries.set(key, promise)
    return promise
  }

  _evictCache() {
    const keys = Array.from(this.queryCache.keys())
    const toDelete = keys.slice(0, Math.floor(MAX_CACHED_QUERIES * 0.2))
    for (const key of toDelete) {
      this.queryCache.delete(key)
    }
  }

  cleanupCache() {
    const now = Date.now()
    const expired = []
    for (const [key, entry] of this.queryCache) {
      if (now - entry.time > QUERY_RESULT_TTL * 2) {
        expired.push(key)
      }
    }
    for (const key of expired) {
      this.queryCache.delete(key)
    }

    const geoCleaned = this.geoCache.cleanupExpired()
    if (geoCleaned > 0) {
      console.log(`[Cache] Cleaned ${geoCleaned} expired geo entries, ${expired.length} query entries`)
    }
  }

  _getPortBounds(portName) {
    const ports = {
      '上海港': { west: 121.38, south: 31.12, east: 121.52, north: 31.40 },
      '宁波舟山港': { west: 121.85, south: 29.85, east: 122.20, north: 30.10 },
      '广州港': { west: 113.40, south: 22.60, east: 113.70, north: 22.85 },
      '深圳港': { west: 113.85, south: 22.40, east: 114.20, north: 22.60 },
      '天津港': { west: 117.60, south: 38.90, east: 117.80, north: 39.10 },
      '青岛港': { west: 120.20, south: 36.00, east: 120.50, north: 36.20 },
    }
    return ports[portName] || { west: 100, south: 10, east: 130, north: 45 }
  }

  safeSend(ws, data) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(data))
    }
  }

  getClientCount() {
    return this.clients.size
  }

  stop() {
    if (this.flushInterval) clearInterval(this.flushInterval)
    if (this.statsRefreshTimer) clearInterval(this.statsRefreshTimer)
    if (this.cpaBroadcastInterval) clearInterval(this.cpaBroadcastInterval)
    this.cpaEngine.stop()
    if (this.wss) this.wss.close()
    if (this.httpServer) this.httpServer.close()
  }
}

export { RealtimeService }
