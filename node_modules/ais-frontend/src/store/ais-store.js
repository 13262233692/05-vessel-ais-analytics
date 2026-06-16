import { reactive, ref } from 'vue'

const vessels = reactive(new Map())
const selectedVessel = ref(null)
const trajectory = ref([])
const activeWarningZone = ref(null)
const warningZoneVessels = ref([])
const collisionAlerts = ref([])
const cpaStats = ref({ totalAlerts: 0, critical: 0, danger: 0, warning: 0 })
const stats = ref({
  totalVessels: 0,
  activeVessels: 0,
  portVessels: 0,
  portCounts: {},
})

const MAX_VESSELS = 100000

function updatePosition(pos) {
  if (vessels.size >= MAX_VESSELS && !vessels.has(pos.mmsi)) return
  vessels.set(pos.mmsi, {
    mmsi: pos.mmsi,
    longitude: pos.longitude,
    latitude: pos.latitude,
    sog: pos.sog,
    cog: pos.cog,
    heading: pos.heading,
    navStatus: pos.navStatus,
    msgType: pos.msgType,
    timestamp: pos.timestamp || new Date().toISOString(),
  })
}

function updateSnapshot(snapshot) {
  for (const pos of snapshot) {
    updatePosition(pos)
  }
}

function getVesselArray() {
  return Array.from(vessels.values())
}

function selectVessel(mmsi) {
  selectedVessel.value = mmsi
}

function clearSelection() {
  selectedVessel.value = null
  trajectory.value = []
}

function setTrajectory(data) {
  trajectory.value = data
}

function setStats(data) {
  stats.value = data
}

function setActiveWarningZone(zone) {
  activeWarningZone.value = zone
}

function setWarningZoneVessels(vessels) {
  warningZoneVessels.value = vessels
}

function setCollisionAlerts(alerts) {
  collisionAlerts.value = alerts
}

function setCpaStats(data) {
  cpaStats.value = data
}

export {
  vessels,
  selectedVessel,
  trajectory,
  activeWarningZone,
  warningZoneVessels,
  collisionAlerts,
  cpaStats,
  stats,
  updatePosition,
  updateSnapshot,
  getVesselArray,
  selectVessel,
  clearSelection,
  setTrajectory,
  setStats,
  setActiveWarningZone,
  setWarningZoneVessels,
  setCollisionAlerts,
  setCpaStats,
}
