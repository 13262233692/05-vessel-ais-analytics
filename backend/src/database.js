import pg from 'pg'
import { DB_CONFIG, CHINA_PORTS } from './constants.js'

const { Pool } = pg

const QUERY_TIMEOUT_MS = 3000
const STATEMENT_TIMEOUT_MS = 2000
const IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS = 5000

class Database {
  constructor() {
    this.pool = null
    this.connected = false
    this._pendingQueries = new Map()
    this._queryCount = 0
    this._slowQueryCount = 0
  }

  async connect() {
    const config = {
      ...DB_CONFIG,
      statement_timeout: STATEMENT_TIMEOUT_MS,
      query_timeout: QUERY_TIMEOUT_MS,
      idle_in_transaction_session_timeout: IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS,
      application_name: 'ais-analytics-backend',
    }
    this.pool = new Pool(config)
    try {
      const client = await this.pool.connect()
      console.log('[DB] Connected to PostgreSQL')
      await client.query(`SET statement_timeout = ${STATEMENT_TIMEOUT_MS}`)
      await client.query(`SET lock_timeout = ${STATEMENT_TIMEOUT_MS}`)
      client.release()
      this.connected = true
      await this.initialize()
    } catch (err) {
      console.warn('[DB] PostgreSQL not available, running in memory-only mode:', err.message)
      this.connected = false
    }
  }

  async initialize() {
    await this.pool.query('CREATE EXTENSION IF NOT EXISTS postgis')
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS vessel_positions (
        id BIGSERIAL PRIMARY KEY,
        mmsi VARCHAR(9) NOT NULL,
        msg_type SMALLINT,
        nav_status SMALLINT,
        sog REAL,
        cog REAL,
        heading SMALLINT,
        rot REAL,
        longitude DOUBLE PRECISION NOT NULL,
        latitude DOUBLE PRECISION NOT NULL,
        geom GEOGRAPHY(POINT, 4326),
        received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `)
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS vessel_static (
        id BIGSERIAL PRIMARY KEY,
        mmsi VARCHAR(9) NOT NULL,
        imo INTEGER,
        callsign VARCHAR(10),
        name VARCHAR(20),
        ship_type SMALLINT,
        length REAL,
        beam REAL,
        draught REAL,
        destination VARCHAR(20),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `)
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS port_zones (
        id SERIAL PRIMARY KEY,
        name VARCHAR(50) NOT NULL,
        geom GEOGRAPHY(POLYGON, 4326),
        center_lon DOUBLE PRECISION,
        center_lat DOUBLE PRECISION
      )
    `)
    await this.createIndexes()
    await this.createMaterializedViews()
    await this.seedPortZones()
  }

  async createIndexes() {
    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS idx_vessel_positions_mmsi
      ON vessel_positions (mmsi)
    `)
    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS idx_vessel_positions_received_at
      ON vessel_positions (received_at DESC)
    `)
    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS idx_vessel_positions_geom
      ON vessel_positions USING GIST (geom)
    `)
    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS idx_vessel_positions_mmsi_received
      ON vessel_positions (mmsi, received_at DESC)
    `)
    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS idx_vessel_positions_geom_received
      ON vessel_positions USING GIST (geom)
      WHERE received_at > NOW() - INTERVAL '30 minutes'
    `)
    await this.pool.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_vessel_static_mmsi
      ON vessel_static (mmsi)
    `)
    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS idx_port_zones_geom
      ON port_zones USING GIST (geom)
    `)
    console.log('[DB] Spatial indexes created (GiST)')
  }

  async createMaterializedViews() {
    await this.pool.query(`
      CREATE MATERIALIZED VIEW IF NOT EXISTS recent_vessel_positions AS
      SELECT DISTINCT ON (mmsi)
        mmsi, longitude, latitude, sog, cog, heading, nav_status, msg_type, received_at, geom
      FROM vessel_positions
      WHERE received_at > NOW() - INTERVAL '30 minutes'
      ORDER BY mmsi, received_at DESC
      WITH DATA
    `)
    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS idx_recent_positions_geom
      ON recent_vessel_positions USING GIST (geom)
    `)
    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS idx_recent_positions_mmsi
      ON recent_vessel_positions (mmsi)
    `)
    console.log('[DB] Materialized view created')
  }

  async refreshMaterializedView() {
    if (!this.connected) return
    try {
      await this.pool.query('REFRESH MATERIALIZED VIEW CONCURRENTLY recent_vessel_positions')
    } catch (err) {
      console.warn('[DB] Refresh MV error:', err.message)
    }
  }

  async seedPortZones() {
    const count = await this.pool.query('SELECT COUNT(*) FROM port_zones')
    if (parseInt(count.rows[0].count) > 0) return

    for (const port of CHINA_PORTS) {
      const coords = port.polygon.map(([lon, lat]) => `${lon} ${lat}`).join(', ')
      const wkt = `POLYGON((${coords}))`
      await this.pool.query(
        `INSERT INTO port_zones (name, geom, center_lon, center_lat)
         VALUES ($1, ST_GeogFromText($2), $3, $4)`,
        [port.name, wkt, port.center[0], port.center[1]]
      )
    }
    console.log(`[DB] Seeded ${CHINA_PORTS.length} port zones`)
  }

  async insertPosition(pos) {
    if (!this.connected) return
    const pointWkt = `SRID=4326;POINT(${pos.longitude} ${pos.latitude})`
    try {
      await this.pool.query(
        `INSERT INTO vessel_positions (mmsi, msg_type, nav_status, sog, cog, heading, rot, longitude, latitude, geom, received_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, ST_GeogFromText($10), $11)`,
        [pos.mmsi, pos.msgType, pos.navStatus, pos.sog, pos.cog, pos.heading, pos.rot,
         pos.longitude, pos.latitude, pointWkt, pos.timestamp]
      )
    } catch (err) {
      if (err.code !== '57014') {
        console.error('[DB] Insert position error:', err.message)
      }
    }
  }

  async upsertStatic(staticData) {
    if (!this.connected) return
    try {
      await this.pool.query(
        `INSERT INTO vessel_static (mmsi, imo, callsign, name, ship_type, length, beam, draught, destination, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
         ON CONFLICT (mmsi) DO UPDATE SET
           imo = EXCLUDED.imo,
           callsign = EXCLUDED.callsign,
           name = EXCLUDED.name,
           ship_type = EXCLUDED.ship_type,
           length = EXCLUDED.length,
           beam = EXCLUDED.beam,
           draught = EXCLUDED.draught,
           destination = EXCLUDED.destination,
           updated_at = NOW()`,
        [staticData.mmsi, staticData.imo, staticData.callsign, staticData.name,
         staticData.shipType, staticData.length, staticData.beam, staticData.draught, staticData.destination]
      )
    } catch (err) {
      if (err.code !== '57014') {
        console.error('[DB] Upsert static error:', err.message)
      }
    }
  }

  async getVesselsInBounds(west, south, east, north) {
    if (!this.connected) return []
    const cacheKey = `bounds:${west.toFixed(3)}:${south.toFixed(3)}:${east.toFixed(3)}:${north.toFixed(3)}`
    return this._withDedup(cacheKey, async () => {
      const startTime = Date.now()
      try {
        const result = await this.pool.query(
          `SELECT mmsi, longitude, latitude, sog, cog, heading, nav_status, msg_type, received_at
           FROM recent_vessel_positions
           WHERE geom && ST_MakeEnvelope($1, $2, $3, $4, 4326)::geography
           LIMIT 50000`,
          [west, south, east, north]
        )
        this._recordQuery(startTime, 'getVesselsInBounds')
        return result.rows
      } catch (err) {
        if (err.code === '57014') {
          console.warn('[DB] Query timeout (bounds):', err.message)
        } else {
          console.error('[DB] Query bounds error:', err.message)
        }
        return []
      }
    })
  }

  async getVesselTrajectory(mmsi, hours = 6) {
    if (!this.connected) return []
    try {
      const result = await this.pool.query(
        `SELECT longitude, latitude, sog, cog, heading, received_at
         FROM vessel_positions
         WHERE mmsi = $1
           AND received_at > NOW() - INTERVAL '${hours} hours'
         ORDER BY received_at ASC
         LIMIT 10000`,
        [mmsi]
      )
      return result.rows
    } catch (err) {
      if (err.code !== '57014') {
        console.error('[DB] Query trajectory error:', err.message)
      }
      return []
    }
  }

  async getPortZoneVessels(portName) {
    if (!this.connected) return []
    const cacheKey = `port:${portName}`
    return this._withDedup(cacheKey, async () => {
      const startTime = Date.now()
      try {
        const result = await this.pool.query(
          `SELECT vp.mmsi, vp.longitude, vp.latitude, vp.sog, vp.cog, vp.heading, vp.nav_status, vp.received_at
           FROM recent_vessel_positions vp, port_zones pz
           WHERE pz.name = $1
             AND vp.geom && pz.geom
             AND ST_Within(vp.geom, pz.geom)
           LIMIT 10000`,
          [portName]
        )
        this._recordQuery(startTime, 'getPortZoneVessels')
        return result.rows
      } catch (err) {
        if (err.code === '57014') {
          console.warn('[DB] Query timeout (port zone):', err.message)
        } else {
          console.error('[DB] Query port zone error:', err.message)
        }
        return []
      }
    })
  }

  async getVesselsInPolygon(polygonCoords) {
    if (!this.connected) return []
    if (!polygonCoords || polygonCoords.length < 3) return []

    const coords = polygonCoords.map(([lon, lat]) => `${lon} ${lat}`).join(', ')
    const wkt = `POLYGON((${coords}))`
    const coordsHash = polygonCoords
      .map(([lon, lat]) => `${lon.toFixed(2)}_${lat.toFixed(2)}`)
      .join('|')
    const cacheKey = `polygon:${coordsHash}`

    return this._withDedup(cacheKey, async () => {
      const startTime = Date.now()
      try {
        const result = await this.pool.query(
          `SELECT vp.mmsi, vp.longitude, vp.latitude, vp.sog, vp.cog, vp.heading, vp.nav_status, vp.received_at
           FROM recent_vessel_positions vp
           WHERE vp.geom && ST_GeogFromText($1)
             AND ST_Within(vp.geom, ST_GeogFromText($1))
           LIMIT 10000`,
          [wkt]
        )
        this._recordQuery(startTime, 'getVesselsInPolygon')
        return result.rows
      } catch (err) {
        if (err.code === '57014') {
          console.warn('[DB] Query timeout (polygon):', err.message)
        } else {
          console.error('[DB] Query polygon error:', err.message)
        }
        return []
      }
    })
  }

  async getStats() {
    if (!this.connected) return { totalVessels: 0, activeVessels: 0, portVessels: 0, portCounts: {} }
    const cacheKey = 'stats'
    return this._withDedup(cacheKey, async () => {
      try {
        const totalResult = await this.pool.query(
          `SELECT COUNT(*) as count FROM vessel_static`
        )
        const activeResult = await this.pool.query(
          `SELECT COUNT(*) as count FROM recent_vessel_positions`
        )
        const portResult = await this.pool.query(
          `SELECT pz.name, COUNT(vp.mmsi) as count
           FROM port_zones pz
           LEFT JOIN recent_vessel_positions vp
             ON vp.geom && pz.geom
            AND ST_Within(vp.geom, pz.geom)
           GROUP BY pz.name`
        )
        const portCounts = {}
        let portVessels = 0
        for (const row of portResult.rows) {
          portCounts[row.name] = parseInt(row.count)
          portVessels += parseInt(row.count)
        }
        return {
          totalVessels: parseInt(totalResult.rows[0].count),
          activeVessels: parseInt(activeResult.rows[0].count),
          portVessels,
          portCounts,
        }
      } catch (err) {
        console.error('[DB] Get stats error:', err.message)
        return { totalVessels: 0, activeVessels: 0, portVessels: 0, portCounts: {} }
      }
    })
  }

  _withDedup(key, fn) {
    const pending = this._pendingQueries.get(key)
    if (pending) return pending

    const promise = fn().finally(() => {
      this._pendingQueries.delete(key)
    })
    this._pendingQueries.set(key, promise)
    return promise
  }

  _recordQuery(startTime, name) {
    const duration = Date.now() - startTime
    this._queryCount++
    if (duration > 1000) {
      this._slowQueryCount++
      console.warn(`[DB] Slow query ${name}: ${duration}ms`)
    }
  }

  async cleanupOldPositions(daysToKeep = 7) {
    if (!this.connected) return
    try {
      const result = await this.pool.query(
        `DELETE FROM vessel_positions WHERE received_at < NOW() - INTERVAL '${daysToKeep} days'`
      )
      if (result.rowCount > 0) {
        console.log(`[DB] Cleaned up ${result.rowCount} old positions`)
      }
    } catch (err) {
      console.error('[DB] Cleanup error:', err.message)
    }
  }

  async disconnect() {
    if (this.pool) {
      await this.pool.end()
      this.connected = false
    }
  }

  getQueryStats() {
    return {
      totalQueries: this._queryCount,
      slowQueries: this._slowQueryCount,
      pendingQueries: this._pendingQueries.size,
      poolSize: this.pool ? this.pool.totalCount : 0,
      idleConnections: this.pool ? this.pool.idleCount : 0,
      waitingRequests: this.pool ? this.pool.waitingCount : 0,
    }
  }
}

export const db = new Database()
