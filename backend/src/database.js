import pg from 'pg'
import { DB_CONFIG, CHINA_PORTS } from './constants.js'

const { Pool } = pg

class Database {
  constructor() {
    this.pool = null
    this.connected = false
  }

  async connect() {
    this.pool = new Pool(DB_CONFIG)
    try {
      const client = await this.pool.connect()
      console.log('[DB] Connected to PostgreSQL')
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
      CREATE UNIQUE INDEX IF NOT EXISTS idx_vessel_static_mmsi
      ON vessel_static (mmsi)
    `)
    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS idx_port_zones_geom
      ON port_zones USING GIST (geom)
    `)
    console.log('[DB] Spatial indexes created (GiST)')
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
      console.error('[DB] Insert position error:', err.message)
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
      console.error('[DB] Upsert static error:', err.message)
    }
  }

  async getVesselsInBounds(west, south, east, north) {
    if (!this.connected) return []
    try {
      const result = await this.pool.query(
        `SELECT DISTINCT ON (mmsi)
           mmsi, longitude, latitude, sog, cog, heading, nav_status, msg_type, received_at
         FROM vessel_positions
         WHERE geom && ST_MakeEnvelope($1, $2, $3, $4, 4326)
           AND received_at > NOW() - INTERVAL '30 minutes'
         ORDER BY mmsi, received_at DESC
         LIMIT 50000`,
        [west, south, east, north]
      )
      return result.rows
    } catch (err) {
      console.error('[DB] Query bounds error:', err.message)
      return []
    }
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
      console.error('[DB] Query trajectory error:', err.message)
      return []
    }
  }

  async getPortZoneVessels(portName) {
    if (!this.connected) return []
    try {
      const result = await this.pool.query(
        `SELECT vp.mmsi, vp.longitude, vp.latitude, vp.sog, vp.cog, vp.heading, vp.nav_status, vp.received_at
         FROM vessel_positions vp, port_zones pz
         WHERE pz.name = $1
           AND ST_Within(vp.geom, pz.geom)
           AND vp.received_at > NOW() - INTERVAL '30 minutes'
         ORDER BY vp.received_at DESC
         LIMIT 10000`,
        [portName]
      )
      return result.rows
    } catch (err) {
      console.error('[DB] Query port zone error:', err.message)
      return []
    }
  }

  async getStats() {
    if (!this.connected) return { totalVessels: 0, activeVessels: 0, portVessels: 0, portCounts: {} }
    try {
      const total = await this.pool.query(
        `SELECT COUNT(DISTINCT mmsi) as count FROM vessel_static`
      )
      const active = await this.pool.query(
        `SELECT COUNT(DISTINCT mmsi) as count FROM vessel_positions WHERE received_at > NOW() - INTERVAL '30 minutes'`
      )
      const portCounts = {}
      for (const port of CHINA_PORTS) {
        const r = await this.pool.query(
          `SELECT COUNT(DISTINCT vp.mmsi) as count
           FROM vessel_positions vp, port_zones pz
           WHERE pz.name = $1
             AND ST_Within(vp.geom, pz.geom)
             AND vp.received_at > NOW() - INTERVAL '30 minutes'`,
          [port.name]
        )
        portCounts[port.name] = parseInt(r.rows[0].count)
      }
      const portVessels = Object.values(portCounts).reduce((a, b) => a + b, 0)
      return {
        totalVessels: parseInt(total.rows[0].count),
        activeVessels: parseInt(active.rows[0].count),
        portVessels,
        portCounts,
      }
    } catch (err) {
      console.error('[DB] Get stats error:', err.message)
      return { totalVessels: 0, activeVessels: 0, portVessels: 0, portCounts: {} }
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
}

export const db = new Database()
