<template>
  <div class="dashboard">
    <VesselMap class="map-container" />
    <div class="left-panels">
      <StatsPanel class="stats-panel" />
      <WarningZonePanel class="warning-panel" />
      <CollisionAlertPanel class="collision-panel" />
    </div>
    <VesselDetail v-if="selectedVessel" class="vessel-detail" />
    <HeaderBar class="header-bar" />
    <LegendPanel class="legend-panel" />
  </div>
</template>

<script setup>
import VesselMap from './components/VesselMap.vue'
import StatsPanel from './components/StatsPanel.vue'
import WarningZonePanel from './components/WarningZonePanel.vue'
import CollisionAlertPanel from './components/CollisionAlertPanel.vue'
import VesselDetail from './components/VesselDetail.vue'
import HeaderBar from './components/HeaderBar.vue'
import LegendPanel from './components/LegendPanel.vue'
import { selectedVessel, updatePosition, updateSnapshot, setStats, setCollisionAlerts, setCpaStats, vessels } from './store/ais-store.js'
import { AisWebSocket, fetchStats } from './services/ais-api.js'
import { generateVessels, tickVessels } from './utils/simulator.js'
import { onMounted, onUnmounted } from 'vue'

let ws = null
let statsTimer = null
let simTimer = null
let simVessels = null
let wsConnected = false

onMounted(() => {
  ws = new AisWebSocket()
  ws.on('positions', (data) => {
    for (const pos of data) {
      updatePosition(pos)
    }
  })
  ws.on('snapshot', (data) => {
    updateSnapshot(data)
    wsConnected = true
  })
  ws.on('collision-alerts', (data) => {
    setCollisionAlerts(data)
  })
  ws.connect()

  setTimeout(() => {
    if (vessels.size === 0) {
      console.log('[App] No WebSocket data received, starting built-in simulator...')
      startSimulator()
    }
  }, 3000)

  fetchStats().then(setStats).catch(() => {})
  statsTimer = setInterval(() => {
    fetchStats().then(setStats).catch(() => {})
  }, 10000)
})

function startSimulator() {
  simVessels = generateVessels(500)
  for (const v of simVessels) {
    updatePosition(v)
  }
  simTimer = setInterval(() => {
    tickVessels(simVessels)
    for (const v of simVessels) {
      updatePosition(v)
    }
    setStats({
      totalVessels: simVessels.length,
      activeVessels: simVessels.length,
      portVessels: Math.floor(simVessels.length * 0.3),
      portCounts: {
        '上海港': Math.floor(simVessels.length * 0.15),
        '宁波舟山港': Math.floor(simVessels.length * 0.12),
        '广州港': Math.floor(simVessels.length * 0.1),
        '深圳港': Math.floor(simVessels.length * 0.08),
        '天津港': Math.floor(simVessels.length * 0.06),
        '青岛港': Math.floor(simVessels.length * 0.05),
      },
    })
  }, 1000)
}

onUnmounted(() => {
  if (ws) ws.disconnect()
  if (statsTimer) clearInterval(statsTimer)
  if (simTimer) clearInterval(simTimer)
})
</script>

<style>
@import url('https://fonts.googleapis.com/css2?family=Orbitron:wght@400;700;900&family=Noto+Sans+SC:wght@300;400;500;700&display=swap');

* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

html, body, #app {
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #0a0e1a;
  color: #e0e8f0;
  font-family: 'Noto Sans SC', sans-serif;
}

.dashboard {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
}

.map-container {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: 1;
}

.header-bar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 10;
}

.left-panels {
  position: absolute;
  top: 80px;
  left: 16px;
  z-index: 10;
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: calc(100vh - 100px);
  overflow-y: auto;
}

.stats-panel {
}

.warning-panel {
}

.collision-panel {
}

.vessel-detail {
  position: absolute;
  top: 80px;
  right: 16px;
  z-index: 10;
}

.legend-panel {
  position: absolute;
  bottom: 16px;
  right: 16px;
  z-index: 10;
}
</style>
