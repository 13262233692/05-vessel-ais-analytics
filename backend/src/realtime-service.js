import { WebSocketServer, WebSocket } from 'ws'
import { createServer } from 'http'
import { db } from './database.js'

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

    this.httpServer.listen(port, () => {
      console.log(`[WS+HTTP] Server listening on port ${port}`)
    })
  }

  handleClientMessage(ws, msg) {
    if (msg.type === 'ping') {
      this.safeSend(ws, { type: 'pong' })
    }
  }

  handleHttpRequest(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }

    if (req.url === '/api/stats') {
      db.getStats().then(stats => {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(stats))
      }).catch(() => {
        res.writeHead(500)
        res.end('Internal server error')
      })
      return
    }

    if (req.url?.startsWith('/api/vessels')) {
      const url = new URL(req.url, `http://localhost`)
      const west = parseFloat(url.searchParams.get('west') || '73')
      const south = parseFloat(url.searchParams.get('south') || '3')
      const east = parseFloat(url.searchParams.get('east') || '135')
      const north = parseFloat(url.searchParams.get('north') || '54')
      db.getVesselsInBounds(west, south, east, north).then(vessels => {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(vessels))
      }).catch(() => {
        res.writeHead(500)
        res.end('Internal server error')
      })
      return
    }

    if (req.url?.startsWith('/api/trajectory')) {
      const url = new URL(req.url, `http://localhost`)
      const mmsi = url.searchParams.get('mmsi')
      if (!mmsi) {
        res.writeHead(400)
        res.end('Missing mmsi parameter')
        return
      }
      db.getVesselTrajectory(mmsi).then(trajectory => {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(trajectory))
      }).catch(() => {
        res.writeHead(500)
        res.end('Internal server error')
      })
      return
    }

    res.writeHead(404)
    res.end('Not found')
  }

  broadcastPosition(pos) {
    this.latestPositions.set(pos.mmsi, pos)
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
    if (this.wss) this.wss.close()
    if (this.httpServer) this.httpServer.close()
  }
}

export { RealtimeService }
