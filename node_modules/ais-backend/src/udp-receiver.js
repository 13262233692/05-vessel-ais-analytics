import dgram from 'dgram'
import { NmeaStateMachine, validateNmeaChecksum, parseNmeaSentence, decodeAisPayload, parseAisPositionMessage, parseAisStaticMessage, extractUint } from './nmea-parser.js'
import { db } from './database.js'
import { UDP_PORT } from './constants.js'

class UdpAisReceiver {
  constructor(onPosition, onStatic) {
    this.server = null
    this.stateMachines = new Map()
    this.onPosition = onPosition
    this.onStatic = onStatic
    this.fragmentBuffers = new Map()
    this.messageCount = 0
    this.errorCount = 0
  }

  start() {
    this.server = dgram.createSocket('udp4')

    this.server.on('message', (msg, rinfo) => {
      this.processMessage(msg, rinfo)
    })

    this.server.on('error', (err) => {
      console.error(`[UDP] Server error: ${err.message}`)
    })

    this.server.on('listening', () => {
      const address = this.server.address()
      console.log(`[UDP] AIS receiver listening on ${address.address}:${address.port}`)
    })

    this.server.bind(UDP_PORT)
  }

  processMessage(msg, rinfo) {
    const key = `${rinfo.address}:${rinfo.port}`
    if (!this.stateMachines.has(key)) {
      this.stateMachines.set(key, new NmeaStateMachine())
    }
    const sm = this.stateMachines.get(key)
    const sentences = sm.feed(msg)
    for (const sentence of sentences) {
      this.handleSentence(sentence)
    }
  }

  handleSentence(sentence) {
    if (!validateNmeaChecksum(sentence)) {
      this.errorCount++
      return
    }

    const parsed = parseNmeaSentence(sentence)
    if (!parsed) {
      this.errorCount++
      return
    }

    if (parsed.fragmentCount > 1) {
      this.handleMultiFragment(parsed)
      return
    }

    this.decodePayload(parsed.payload, parsed.fillBits)
  }

  handleMultiFragment(parsed) {
    const key = `${parsed.sequentialId || 'default'}_${parsed.channel}`
    if (!this.fragmentBuffers.has(key)) {
      this.fragmentBuffers.set(key, { fragments: new Map(), total: parsed.fragmentCount })
    }
    const buf = this.fragmentBuffers.get(key)
    buf.fragments.set(parsed.fragmentNumber, parsed.payload)

    if (buf.fragments.size === buf.total) {
      let fullPayload = ''
      for (let i = 1; i <= buf.total; i++) {
        fullPayload += buf.fragments.get(i) || ''
      }
      this.fragmentBuffers.delete(key)
      this.decodePayload(fullPayload, parsed.fillBits)
    }
  }

  decodePayload(payload, fillBits) {
    try {
      const bits = decodeAisPayload(payload, fillBits)
      if (bits.length < 6) return

      const msgType = extractUint(bits, 0, 6)

      if ([1, 2, 3, 18, 19, 27].includes(msgType)) {
        const pos = parseAisPositionMessage(bits)
        if (pos) {
          this.messageCount++
          this.onPosition(pos)
        }
      } else if (fullType === 5) {
        const staticData = parseAisStaticMessage(bits)
        if (staticData) {
          this.onStatic(staticData)
        }
      }
    } catch (err) {
      this.errorCount++
    }
  }

  getStats() {
    return {
      messageCount: this.messageCount,
      errorCount: this.errorCount,
      activeSources: this.stateMachines.size,
    }
  }

  stop() {
    if (this.server) {
      this.server.close()
    }
  }
}

export { UdpAisReceiver }
