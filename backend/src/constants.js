export const AIS_MESSAGE_TYPES = {
  POSITION_REPORT_CLASS_A: 1,
  POSITION_REPORT_CLASS_A_ASSIGNED: 2,
  POSITION_REPORT_CLASS_A_RESPONSE: 3,
  BASE_STATION_REPORT: 4,
  STATIC_AND_VOYAGE_RELATED: 5,
  BINARY_ACKNOWLEDGE: 6,
  BINARY_BROADCAST: 7,
  STANDARD_SAR_AIRCRAFT: 9,
  UTC_DATE_INQUIRY: 10,
  UTC_DATE_RESPONSE: 11,
  ADDRESS_SAFETY_RELATED: 12,
  SAFETY_BROADCAST: 14,
  INTERROGATION: 15,
  ASSIGNMENT_MODE: 16,
  DGNSS_BROADCAST: 17,
  STANDARD_CLASS_B_POSITION: 18,
  EXTENDED_CLASS_B_POSITION: 19,
  DATA_LINK_MANAGEMENT: 20,
  AID_TO_NAVIGATION: 21,
  CHANNEL_MANAGEMENT: 22,
  GROUP_ASSIGNMENT: 23,
  STATIC_DATA_REPORT: 24,
  SINGLE_SLOT_BINARY: 25,
  MULTIPLE_SLOT_BINARY: 26,
  POSITION_REPORT_LONG: 27,
}

export const NAV_STATUS = [
  'Under way using engine',
  'At anchor',
  'Not under command',
  'Restricted manoeuvrability',
  'Constrained by her draught',
  'Moored',
  'Aground',
  'Engaged in fishing',
  'Under way sailing',
  'Reserved HSC',
  'Reserved WIG',
  'Reserved',
  'Reserved',
  'Reserved',
  'Reserved',
  'Not defined',
]

export const SHIP_TYPES = {
  0: 'Not available',
  20: 'Wing in ground',
  30: 'Fishing',
  31: 'Towing',
  32: 'Towing: length exceeds 200m or breadth exceeds 25m',
  33: 'Dredging or underwater ops',
  34: 'Diving ops',
  35: 'Military ops',
  36: 'Sailing',
  37: 'Pleasure Craft',
  40: 'High speed craft',
  50: 'Pilot Vessel',
  51: 'Search and Rescue vessel',
  52: 'Tug',
  53: 'Port Tender',
  54: 'Anti-pollution equipment',
  55: 'Law Enforcement',
  56: 'Spare - Local Vessel',
  57: 'Spare - Local Vessel',
  58: 'Medical Transport',
  59: 'Noncombatant ship',
  60: 'Passenger',
  70: 'Cargo',
  80: 'Tanker',
  90: 'Other Type',
}

export const UDP_PORT = 4001
export const WS_PORT = 4000
export const HTTP_PORT = 4000
export const API_PORT = 4000

export const DB_CONFIG = {
  host: process.env.PGHOST || 'localhost',
  port: parseInt(process.env.PGPORT || '5432'),
  database: process.env.PGDATABASE || 'ais_db',
  user: process.env.PGUSER || 'ais_admin',
  password: process.env.PGPASSWORD || 'ais_password',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
}

export const CHINA_PORTS = [
  {
    name: '上海港',
    polygon: [
      [121.38, 31.12], [121.52, 31.12], [121.52, 31.40],
      [121.38, 31.40], [121.38, 31.12],
    ],
    center: [121.47, 31.23],
  },
  {
    name: '宁波舟山港',
    polygon: [
      [121.85, 29.85], [122.20, 29.85], [122.20, 30.10],
      [121.85, 30.10], [121.85, 29.85],
    ],
    center: [122.02, 29.97],
  },
  {
    name: '广州港',
    polygon: [
      [113.40, 22.60], [113.70, 22.60], [113.70, 22.85],
      [113.40, 22.85], [113.40, 22.60],
    ],
    center: [113.55, 22.73],
  },
  {
    name: '深圳港',
    polygon: [
      [113.85, 22.40], [114.20, 22.40], [114.20, 22.60],
      [113.85, 22.60], [113.85, 22.40],
    ],
    center: [114.02, 22.50],
  },
  {
    name: '天津港',
    polygon: [
      [117.60, 38.90], [117.80, 38.90], [117.80, 39.10],
      [117.60, 39.10], [117.60, 38.90],
    ],
    center: [117.70, 39.00],
  },
  {
    name: '青岛港',
    polygon: [
      [120.20, 36.00], [120.50, 36.00], [120.50, 36.20],
      [120.20, 36.20], [120.20, 36.00],
    ],
    center: [120.35, 36.10],
  },
]
