const WS_URL = `ws://${window.location.hostname}:4000`
const API_BASE = `http://${window.location.hostname}:4000/api`

class RequestController {
  constructor() {
    this.abortControllers = new Map()
    this.pendingPromises = new Map()
    this.cache = new Map()
    this.cacheTTL = 2000
  }

  cancel(key) {
    const ctrl = this.abortControllers.get(key)
    if (ctrl) {
      ctrl.abort()
      this.abortControllers.delete(key)
    }
    this.pendingPromises.delete(key)
  }

  cancelAll() {
    for (const ctrl of this.abortControllers.values()) {
      ctrl.abort()
    }
    this.abortControllers.clear()
    this.pendingPromises.clear()
  }

  async fetchWithCancel(key, url, options = {}) {
    const cached = this.cache.get(key)
    if (cached && Date.now() - cached.time < this.cacheTTL) {
      return cached.data.clone ? await cached.data.json() : cached.data
    }

    const pending = this.pendingPromises.get(key)
    if (pending) {
      return pending
    }

    this.cancel(key)

    const controller = new AbortController()
    this.abortControllers.set(key, controller)

    const promise = fetch(url, {
      ...options,
      signal: controller.signal,
    }).then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json()
      this.cache.set(key, { data, time: Date.now() })
      if (this.cache.size > 50) {
        const keys = Array.from(this.cache.keys())
        for (let i = 0; i < 20; i++) {
          this.cache.delete(keys[i])
        }
      }
      return data
    }).catch((err) => {
      if (err.name === 'AbortError') {
        return null
      }
      throw err
    }).finally(() => {
      this.abortControllers.delete(key)
      this.pendingPromises.delete(key)
    })

    this.pendingPromises.set(key, promise)
    return promise
  }

  async fetchWithDebounce(key, url, options, delay = 300) {
    if (this._debounceTimers) this._debounceTimers = {}
    if (this._debounceTimers[key]) {
      clearTimeout(this._debounceTimers[key])
    }
    return new Promise((resolve, reject) => {
      this._debounceTimers[key] = setTimeout(() => {
        this.fetchWithCancel(key, url, options).then(resolve).catch(reject)
      }, delay)
    })
  }

  clearCache() {
    this.cache.clear()
  }
}

const requestCtrl = new RequestController()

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

export async function fetchVesselsInBounds(west, south, east, north, options = {}) {
  const key = `vessels:${west.toFixed(2)}:${south.toFixed(2)}:${east.toFixed(2)}:${north.toFixed(2)}`
  const url = `${API_BASE}/vessels?west=${west}&south=${south}&east=${east}&north=${north}`
  if (options.debounce) {
    return requestCtrl.fetchWithDebounce(key, url, {}, 300)
  }
  return requestCtrl.fetchWithCancel(key, url)
}

export async function fetchVesselTrajectory(mmsi) {
  const key = `trajectory:${mmsi}`
  return requestCtrl.fetchWithCancel(key, `${API_BASE}/trajectory?mmsi=${mmsi}`)
}

export async function fetchStats() {
  try {
    return requestCtrl.fetchWithCancel('stats', `${API_BASE}/stats`)
  } catch {
    return { totalVessels: 0, activeVessels: 0, portVessels: 0, portCounts: {} }
  }
}

export async function fetchPortVessels(portName) {
  const key = `port:${portName}`
  return requestCtrl.fetchWithCancel(key, `${API_BASE}/port-vessels?port=${encodeURIComponent(portName)}`)
}

export async function fetchPolygonVessels(polygon) {
  const key = `polygon:${polygon.map(p => `${p[0].toFixed(2)}_${p[1].toFixed(2)}`).join('|')}`
  return requestCtrl.fetchWithCancel(key, `${API_BASE}/polygon-vessels`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ polygon }),
  })
}

export async function fetchCollisionAlerts() {
  return requestCtrl.fetchWithCancel('collision-alerts', `${API_BASE}/collision-alerts`)
}

export { AisWebSocket, requestCtrl }
