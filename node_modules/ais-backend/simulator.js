import dgram from 'dgram'
import { CHINA_PORTS, UDP_PORT } from './src/constants.js'

const MMSI_PREFIXES = [
  '412', '413', '414', '415', '416', '417',
]

const VESSEL_NAMES = [
  '远洋和平', '中远海运', '东方明珠', '港通四海', '安澜号',
  '远征号', '天权号', '紫云号', '银河号', '星辰号',
  '鲲鹏号', '蛟龙号', '飞鸿号', '凌云号', '长征号',
  '瀚海号', '沧海号', '东风号', '黄海号', '渤海号',
]

const SHIP_TYPES = [70, 80, 60, 30, 50, 52, 31, 36, 37, 90]

const DESTINATIONS = [
  '上海', '宁波', '广州', '深圳', '天津', '青岛',
  '大连', '厦门', '连云港', '湛江', '福州', '烟台',
]

function randomInRange(min, max) {
  return min + Math.random() * (max - min)
}

function generateMMSI() {
  const prefix = MMSI_PREFIXES[Math.floor(Math.random() * MMSI_PREFIXES.length)]
  const suffix = Math.floor(Math.random() * 1000000).toString().padStart(6, '0')
  return prefix + suffix
}

function computeChecksum(sentence) {
  let cs = 0
  for (let i = 1; i < sentence.length; i++) {
    if (sentence[i] === '*') break
    cs ^= sentence.charCodeAt(i)
  }
  return cs.toString(16).padStart(2, '0').toUpperCase()
}

function encodeAisPayload(bits) {
  let payload = ''
  const padded = [...bits]
  while (padded.length % 6 !== 0) padded.push(0)
  for (let i = 0; i < padded.length; i += 6) {
    let val = 0
    for (let j = 0; j < 6; j++) {
      val = (val << 1) | padded[i + j]
    }
    let ch = val + 48
    if (ch > 119) ch += 8
    payload += String.fromCharCode(ch)
  }
  return payload
}

function intToBits(value, length) {
  const bits = []
  for (let i = length - 1; i >= 0; i--) {
    bits.push((value >> i) & 1)
  }
  return bits
}

function stringToBits(str, bitLength) {
  const bits = []
  const padded = str.padEnd(Math.ceil(bitLength / 6), '@')
  for (let i = 0; i < Math.ceil(bitLength / 6); i++) {
    let charCode = padded.charCodeAt(i)
    if (charCode < 32) charCode += 64
    const charBits = intToBits(charCode, 6)
    bits.push(...charBits)
  }
  return bits.slice(0, bitLength)
}

function generatePositionMessage(mmsi, lon, lat, sog, cog, heading) {
  const bits = []
  bits.push(...intToBits(1, 6))       // msg type 1
  bits.push(...intToBits(0, 2))       // repeat
  bits.push(...intToBits(parseInt(mmsi), 30)) // mmsi
  bits.push(...intToBits(0, 4))       // nav status
  bits.push(...intToBits(0, 8))       // rot
  bits.push(...intToBits(Math.round(sog * 10), 10)) // sog
  bits.push(...intToBits(1, 1))       // position accuracy
  const lonVal = Math.round(lon * 600000)
  const latVal = Math.round(lat * 600000)
  if (lonVal >= 0) {
    bits.push(...intToBits(lonVal, 28))
  } else {
    const buf = new ArrayBuffer(4)
    new DataView(buf).setInt32(0, lonVal)
    const unsigned = new DataView(buf).getUint32(0)
    bits.push(...intToBits(unsigned, 28))
  }
  if (latVal >= 0) {
    bits.push(...intToBits(latVal, 27))
  } else {
    const buf = new ArrayBuffer(4)
    new DataView(buf).setInt32(0, latVal)
    const unsigned = new DataView(buf).getUint32(0)
    bits.push(...intToBits(unsigned, 27))
  }
  bits.push(...intToBits(Math.round(cog * 10), 12)) // cog
  bits.push(...intToBits(heading === null ? 511 : heading, 9)) // heading
  bits.push(...intToBits(0, 6))       // timestamp
  bits.push(...intToBits(0, 2))       // reserved

  const fillBits = (6 - (bits.length % 6)) % 6
  const payload = encodeAisPayload(bits)

  const sentence = `!AIVDM,1,1,,A,${payload},${fillBits}`
  const checksum = computeChecksum(sentence)
  return `${sentence}*${checksum}`
}

function generateStaticMessage(mmsi, name, shipType, destination) {
  const bits = []
  bits.push(...intToBits(5, 6))
  bits.push(...intToBits(0, 2))
  bits.push(...intToBits(parseInt(mmsi), 30))
  bits.push(...intToBits(0, 2)) // ais version
  bits.push(...intToBits(Math.floor(Math.random() * 9000000) + 1000000, 30)) // imo
  bits.push(...stringToBits('CN' + Math.floor(Math.random() * 9999), 42)) // callsign
  bits.push(...stringToBits(name, 120))
  bits.push(...intToBits(shipType, 8))
  bits.push(...intToBits(50, 9))   // dimBow
  bits.push(...intToBits(150, 9))  // dimStern
  bits.push(...intToBits(10, 6))   // dimPort
  bits.push(...intToBits(10, 6))   // dimStarboard
  bits.push(...intToBits(0, 4))    // epfd
  bits.push(...intToBits(0, 4))    // month
  bits.push(...intToBits(0, 5))    // day
  bits.push(...intToBits(0, 4))    // hour
  bits.push(...intToBits(0, 6))    // minute
  bits.push(...intToBits(0, 2))    // draught
  bits.push(...stringToBits(destination, 120))

  const fillBits = (6 - (bits.length % 6)) % 6
  const payload = encodeAisPayload(bits)

  const sentence1 = `!AIVDM,2,1,,A,${payload.substring(0, Math.floor(payload.length / 2))},0`
  const sentence2 = `!AIVDM,2,2,,A,${payload.substring(Math.floor(payload.length / 2))},${fillBits}`
  const cs1 = computeChecksum(sentence1)
  const cs2 = computeChecksum(sentence2)
  return [`${sentence1}*${cs1}`, `${sentence2}*${cs2}`]
}

class Simulator {
  constructor() {
    this.vessels = []
    this.client = dgram.createSocket('udp4')
  }

  init(count = 500) {
    console.log(`[Simulator] Initializing ${count} vessels...`)
    for (let i = 0; i < count; i++) {
      const port = CHINA_PORTS[Math.floor(Math.random() * CHINA_PORTS.length)]
      const mmsi = generateMMSI()
      const lon = port.center[0] + randomInRange(-0.5, 0.5)
      const lat = port.center[1] + randomInRange(-0.3, 0.3)
      this.vessels.push({
        mmsi,
        name: VESSEL_NAMES[Math.floor(Math.random() * VESSEL_NAMES.length)] + i,
        shipType: SHIP_TYPES[Math.floor(Math.random() * SHIP_TYPES.length)],
        destination: DESTINATIONS[Math.floor(Math.random() * DESTINATIONS.length)],
        lon,
        lat,
        sog: randomInRange(0, 18),
        cog: randomInRange(0, 360),
        heading: Math.floor(randomInRange(0, 360)),
        cogRate: randomInRange(-2, 2),
        sogRate: randomInRange(-0.5, 0.5),
      })
    }
  }

  tick() {
    for (const v of this.vessels) {
      v.cog += v.cogRate * 0.1
      v.sog += v.sogRate * 0.1
      if (v.sog < 0) { v.sog = 0; v.sogRate = Math.abs(v.sogRate) }
      if (v.sog > 25) { v.sog = 25; v.sogRate = -Math.abs(v.sogRate) }
      if (v.cog < 0) v.cog += 360
      if (v.cog >= 360) v.cog -= 360

      const cogRad = (v.cog * Math.PI) / 180
      const speedMps = v.sog * 0.514444
      const dt = 1
      v.lon += (speedMps * Math.sin(cogRad) * dt) / (111320 * Math.cos(v.lat * Math.PI / 180))
      v.lat += (speedMps * Math.cos(cogRad) * dt) / 110540

      if (v.lon < 108) { v.lon = 108; v.cogRate = -v.cogRate }
      if (v.lon > 125) { v.lon = 125; v.cogRate = -v.cogRate }
      if (v.lat < 18) { v.lat = 18; v.cogRate = -v.cogRate }
      if (v.lat > 42) { v.lat = 42; v.cogRate = -v.cogRate }
    }
  }

  sendPositions() {
    const messages = []
    for (const v of this.vessels) {
      messages.push(generatePositionMessage(v.mmsi, v.lon, v.lat, v.sog, v.cog, v.heading))
    }
    this.sendBatch(messages)
  }

  sendStatic() {
    const messages = []
    for (let i = 0; i < Math.min(10, this.vessels.length); i++) {
      const v = this.vessels[Math.floor(Math.random() * this.vessels.length)]
      messages.push(...generateStaticMessage(v.mmsi, v.name, v.shipType, v.destination))
    }
    this.sendBatch(messages)
  }

  sendBatch(messages) {
    for (const msg of messages) {
      const buf = Buffer.from(msg + '\r\n')
      this.client.send(buf, UDP_PORT, '127.0.0.1', (err) => {
        if (err) console.error('[Simulator] Send error:', err.message)
      })
    }
  }

  run(count = 500) {
    this.init(count)
    console.log(`[Simulator] Starting simulation with ${this.vessels.length} vessels`)
    console.log(`[Simulator] Sending to UDP port ${UDP_PORT}`)

    setInterval(() => {
      this.tick()
      this.sendPositions()
    }, 1000)

    setInterval(() => {
      this.sendStatic()
    }, 5000)

    console.log('[Simulator] Running. Press Ctrl+C to stop.')
  }
}

const vesselCount = parseInt(process.argv[2] || '500')
const sim = new Simulator()
sim.run(vesselCount)
