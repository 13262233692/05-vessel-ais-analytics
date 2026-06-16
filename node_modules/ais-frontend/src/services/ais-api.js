const WS_URL = `ws://${window.location.hostname}:4000`
const API_BASE = `http://${window.location.hostname}:4000/api`

class AisWebSocket {
  constructor() {
    this.ws = null
    this.handlers = new Map()
    this.reconnectTimer = null
    this.reconnectDelay = 1000
    this.maxReconnectDelay = 30000
  }

  connect() {
    try {
      this.ws = new WebSocket(WS_URL)
    } catch {
      this.scheduleReconnect()
      return
    }

    this.ws.onopen = () => {
      console.log('[WS] Connected')
      this.reconnectDelay = 1000
    }

    this.ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data)
        const handler = this.handlers.get(msg.type)
        if (handler) {
          handler(msg.data)
        }
      } catch {}
    }

    this.ws.onclose = () => {
      console.log('[WS] Disconnected')
      this.scheduleReconnect()
    }

    this.ws.onerror = () => {
      this.ws.close()
    }
  }

  on(type, handler) {
    this.handlers.set(type, handler)
  }

  scheduleReconnect() {
    if (this.reconnectTimer) return
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.connect()
    }, this.reconnectDelay)
    this.reconnectDelay = Math.min(this.reconnectDelay * 1.5, this.maxReconnectDelay)
  }

  send(data) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data))
    }
  }

  disconnect() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.ws) {
      this.ws.close()
    }
  }
}

export async function fetchVesselsInBounds(west, south, east, north) {
  try {
    const res = await fetch(
      `${API_BASE}/vessels?west=${west}&south=${south}&east=${east}&north=${north}`
    )
    return await res.json()
  } catch {
    return []
  }
}

export async function fetchVesselTrajectory(mmsi) {
  try {
    const res = await fetch(`${API_BASE}/trajectory?mmsi=${mmsi}`)
    return await res.json()
  } catch {
    return []
  }
}

export async function fetchStats() {
  try {
    const res = await fetch(`${API_BASE}/stats`)
    return await res.json()
  } catch {
    return { totalVessels: 0, activeVessels: 0, portVessels: 0, portCounts: {} }
  }
}

export { AisWebSocket }
