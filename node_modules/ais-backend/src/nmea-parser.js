export class NmeaStateMachine {
  constructor() {
    this.reset()
  }

  reset() {
    this.state = 'IDLE'
    this.buffer = ''
    this.sentences = []
  }

  feed(data) {
    const str = typeof data === 'string' ? data : data.toString('utf-8')
    for (let i = 0; i < str.length; i++) {
      const ch = str[i]
      switch (this.state) {
        case 'IDLE':
          if (ch === '!') {
            this.buffer = ch
            this.state = 'IN_SENTENCE'
          }
          break
        case 'IN_SENTENCE':
          if (ch === '\r' || ch === '\n') {
            if (this.buffer.length > 0) {
              this.sentences.push(this.buffer)
            }
            this.buffer = ''
            this.state = 'LINE_END'
          } else if (ch === '!') {
            if (this.buffer.length > 0) {
              this.sentences.push(this.buffer)
            }
            this.buffer = '!'
          } else {
            this.buffer += ch
          }
          break
        case 'LINE_END':
          if (ch === '\n' || ch === '\r') {
            break
          }
          if (ch === '!') {
            this.buffer = '!'
            this.state = 'IN_SENTENCE'
          } else {
            this.state = 'IDLE'
          }
          break
      }
    }
    return this.flush()
  }

  flush() {
    const result = [...this.sentences]
    this.sentences = []
    return result
  }
}

export function validateNmeaChecksum(sentence) {
  const starIdx = sentence.lastIndexOf('*')
  if (starIdx === -1) return false
  const payload = sentence.substring(1, starIdx)
  const declared = parseInt(sentence.substring(starIdx + 1), 16)
  let computed = 0
  for (let i = 0; i < payload.length; i++) {
    computed ^= payload.charCodeAt(i)
  }
  return computed === declared
}

export function decodeAisPayload(payload, fillBits) {
  const bitArray = []
  for (let i = 0; i < payload.length; i++) {
    const c = payload.charCodeAt(i)
    let val = c - 48
    if (val > 40) val -= 8
    for (let bit = 5; bit >= 0; bit--) {
      bitArray.push((val >> bit) & 1)
    }
  }
  if (fillBits > 0 && bitArray.length >= fillBits) {
    bitArray.splice(bitArray.length - fillBits, fillBits)
  }
  return bitArray
}

export function extractUint(bits, start, length) {
  let val = 0
  for (let i = 0; i < length; i++) {
    val = (val << 1) | bits[start + i]
  }
  return val
}

function extractInt(bits, start, length) {
  const val = extractUint(bits, start, length)
  if (bits[start] === 1) {
    return val - (1 << length)
  }
  return val
}

function extractString(bits, start, length) {
  const charCount = Math.floor(length / 6)
  let str = ''
  for (let i = 0; i < charCount; i++) {
    const charVal = extractUint(bits, start + i * 6, 6)
    if (charVal < 32) {
      str += String.fromCharCode(charVal + 64)
    } else {
      str += String.fromCharCode(charVal)
    }
  }
  return str.replace(/@+$/, '').trim()
}

function convertSextantToDecimal(raw, directionPos, directionNeg) {
  const sign = raw < 0 ? -1 : 1
  const absRaw = Math.abs(raw)
  const degrees = Math.floor(absRaw / 10000)
  const minutes = (absRaw - degrees * 10000) / 100
  const decimal = degrees + minutes / 60
  return sign * decimal * (raw < 0 ? -1 : 1) >= 0
    ? (directionPos === 'S' || directionPos === 'W' ? -decimal : decimal)
    : decimal
}

export function parseAisPositionMessage(bits) {
  const msgType = extractUint(bits, 0, 6)
  if (![1, 2, 3, 18, 19, 27].includes(msgType)) return null

  const repeat = extractUint(bits, 6, 2)
  const mmsi = extractUint(bits, 8, 30)
  const navStatus = extractUint(bits, 38, 4)
  let rotRaw = extractInt(bits, 42, 8)
  const sog = extractUint(bits, 50, 10) / 10
  const lonRaw = extractInt(bits, 57, 28)
  const latRaw = extractInt(bits, 85, 27)
  const cog = extractUint(bits, 112, 12) / 10
  const heading = extractUint(bits, 124, 9)

  let rot
  if (rotRaw === -128) {
    rot = null
  } else if (rotRaw === 127) {
    rot = 720 / 60
  } else if (rotRaw === -127) {
    rot = -720 / 60
  } else {
    rot = (rotRaw / 4.733) * (rotRaw / 4.733) * Math.sign(rotRaw) / 60
  }

  const longitude = lonRaw === 0x6791AC0 ? null : lonRaw / 600000
  const latitude = latRaw === 0x3412140 ? null : latRaw / 600000

  if (longitude === null || latitude === null) return null
  if (longitude < -180 || longitude > 180 || latitude < -90 || latitude > 90) return null

  return {
    msgType,
    repeat,
    mmsi: mmsi.toString().padStart(9, '0'),
    navStatus,
    rot,
    sog,
    longitude,
    latitude,
    cog,
    heading: heading === 511 ? null : heading,
    timestamp: new Date().toISOString(),
  }
}

export function parseAisStaticMessage(bits) {
  const msgType = extractUint(bits, 0, 6)
  if (msgType !== 5) return null

  const mmsi = extractUint(bits, 8, 30)
  const aisVersion = extractUint(bits, 38, 2)
  const imo = extractUint(bits, 40, 30)
  const callsign = extractString(bits, 70, 42)
  const name = extractString(bits, 112, 120)
  const shipType = extractUint(bits, 232, 8)
  const dimBow = extractUint(bits, 240, 9)
  const dimStern = extractUint(bits, 249, 9)
  const dimPort = extractUint(bits, 258, 6)
  const dimStarboard = extractUint(bits, 264, 6)
  const draught = extractUint(bits, 294, 8) / 10
  const destination = extractString(bits, 302, 120)

  return {
    msgType,
    mmsi: mmsi.toString().padStart(9, '0'),
    aisVersion,
    imo: imo || null,
    callsign,
    name,
    shipType,
    length: dimBow + dimStern,
    beam: dimPort + dimStarboard,
    draught,
    destination,
  }
}

export function parseNmeaSentence(sentence) {
  if (!sentence.startsWith('!')) return null
  const parts = sentence.split(',')
  if (parts.length < 7) return null

  const talker = parts[0].substring(1, 3)
  const sentenceType = parts[0].substring(3)
  const fragmentCount = parseInt(parts[1])
  const fragmentNumber = parseInt(parts[2])
  const sequentialId = parts[3] === '' ? null : parseInt(parts[3])
  const channel = parts[4]
  const payload = parts[5]
  const fillBitsStr = parts[6]
  const fillBits = fillBitsStr ? parseInt(fillBitsStr.split('*')[0]) : 0

  return {
    talker,
    sentenceType,
    fragmentCount,
    fragmentNumber,
    sequentialId,
    channel,
    payload,
    fillBits,
  }
}
