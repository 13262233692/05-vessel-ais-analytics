<template>
  <div class="zone-panel">
    <div class="zone-header">
      <span class="zone-title">警戒海域监控</span>
      <span class="zone-count">{{ results.length }}</span>
    </div>

    <div class="zone-selector">
      <button
        v-for="zone in warningZones"
        :key="zone.name"
        :class="['zone-btn', { active: activeZone === zone.name }]"
        @click="selectZone(zone)"
      >
        {{ zone.name }}
      </button>
    </div>

    <div class="zone-status" v-if="loading">
      <div class="spinner"></div>
      <span>查询中...</span>
    </div>

    <div class="zone-status success" v-else-if="results.length > 0">
      <span class="status-icon">✓</span>
      <span>命中 {{ results.length }} 艘船舶</span>
      <span class="latency">{{ responseTime }}ms</span>
    </div>

    <div class="zone-status empty" v-else>
      <span class="status-icon">○</span>
      <span>暂无船舶</span>
    </div>

    <div class="zone-details" v-if="results.length > 0">
      <div class="zone-detail-row header">
        <span>MMSI</span>
        <span>航速</span>
        <span>航向</span>
      </div>
      <div class="zone-detail-row" v-for="vessel in displayResults" :key="vessel.mmsi" @click="onVesselClick(vessel.mmsi)">
        <span class="mmsi">{{ vessel.mmsi }}</span>
        <span class="sog">{{ vessel.sog?.toFixed(1) || '--' }} kn</span>
        <span class="cog">{{ vessel.cog?.toFixed(0) || '--' }}°</span>
      </div>
      <div class="zone-more" v-if="results.length > 20">
        等 {{ results.length }} 艘船舶
      </div>
    </div>

    <div class="cache-info" v-if="cacheInfo">
      <span class="cache-badge" :class="cacheInfo.hit ? 'hit' : 'miss'">
        {{ cacheInfo.hit ? '缓存命中' : '未命中' }}
      </span>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { fetchPolygonVessels, requestCtrl } from '../services/ais-api.js'
import { selectVessel, setActiveWarningZone, setWarningZoneVessels } from '../store/ais-store.js'

const warningZones = [
  {
    name: '长江口警戒区',
    polygon: [
      [121.50, 31.20], [122.00, 31.20], [122.00, 31.50],
      [121.70, 31.65], [121.50, 31.50], [121.50, 31.20],
    ],
  },
  {
    name: '舟山渔场警戒',
    polygon: [
      [121.80, 29.70], [122.50, 29.70], [122.50, 30.30],
      [121.80, 30.30], [121.80, 29.70],
    ],
  },
  {
    name: '渤海湾警戒区',
    polygon: [
      [117.50, 38.60], [118.50, 38.60], [118.50, 39.30],
      [117.80, 39.50], [117.50, 39.30], [117.50, 38.60],
    ],
  },
  {
    name: '珠江口警戒',
    polygon: [
      [113.50, 22.30], [113.90, 22.30], [113.90, 22.70],
      [113.65, 22.85], [113.50, 22.70], [113.50, 22.30],
    ],
  },
  {
    name: '青岛外海警戒',
    polygon: [
      [120.30, 35.80], [120.80, 35.80], [120.80, 36.20],
      [120.55, 36.35], [120.30, 36.20], [120.30, 35.80],
    ],
  },
  {
    name: '台湾海峡警戒',
    polygon: [
      [118.50, 23.50], [119.50, 23.50], [119.50, 25.00],
      [118.50, 25.00], [118.50, 23.50],
    ],
  },
]

const activeZone = ref(null)
const results = ref([])
const loading = ref(false)
const responseTime = ref(0)
const cacheInfo = ref(null)
let debounceTimer = null

const displayResults = computed(() => {
  return results.value.slice(0, 20)
})

function selectZone(zone) {
  if (activeZone.value === zone.name && results.value.length > 0) return
  activeZone.value = zone.name
  setActiveWarningZone({ name: zone.name, polygon: zone.polygon })
  debounceQuery(zone.polygon)
}

function debounceQuery(polygon) {
  if (debounceTimer) clearTimeout(debounceTimer)
  loading.value = true

  requestCtrl.cancel('polygon-query')

  debounceTimer = setTimeout(() => {
    doQuery(polygon)
  }, 300)
}

async function doQuery(polygon) {
  const startTime = Date.now()
  try {
    const data = await fetchPolygonVessels(polygon)
    responseTime.value = Date.now() - startTime
    if (data !== null) {
      results.value = data || []
      setWarningZoneVessels(data || [])
      cacheInfo.value = { hit: responseTime.value < 50 }
    }
  } catch (err) {
    results.value = []
    setWarningZoneVessels([])
  } finally {
    loading.value = false
  }
}

function onVesselClick(mmsi) {
  selectVessel(mmsi)
}

watch(activeZone, () => {
  results.value = []
})
</script>

<style scoped>
.zone-panel {
  width: 260px;
  background: rgba(8, 14, 30, 0.92);
  border: 1px solid rgba(0, 180, 255, 0.2);
  border-radius: 8px;
  backdrop-filter: blur(12px);
  overflow: hidden;
}

.zone-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
  border-bottom: 1px solid rgba(0, 180, 255, 0.15);
}

.zone-title {
  font-size: 13px;
  font-weight: 700;
  color: #ff9500;
  letter-spacing: 2px;
}

.zone-count {
  font-family: 'Orbitron', monospace;
  font-size: 16px;
  font-weight: 700;
  color: #ff4444;
  text-shadow: 0 0 8px rgba(255, 68, 68, 0.4);
}

.zone-selector {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 12px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
}

.zone-btn {
  padding: 5px 10px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 4px;
  color: rgba(180, 200, 220, 0.7);
  font-size: 11px;
  cursor: pointer;
  transition: all 0.2s;
  font-family: 'Noto Sans SC', sans-serif;
}

.zone-btn:hover {
  background: rgba(255, 149, 0, 0.1);
  border-color: rgba(255, 149, 0, 0.3);
  color: #ff9500;
}

.zone-btn.active {
  background: rgba(255, 68, 68, 0.15);
  border-color: rgba(255, 68, 68, 0.4);
  color: #ff6666;
}

.zone-status {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  font-size: 12px;
  color: rgba(180, 200, 220, 0.7);
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
}

.zone-status.success {
  color: #00ff88;
}

.zone-status.empty {
  color: rgba(140, 180, 220, 0.5);
}

.status-icon {
  font-size: 12px;
}

.spinner {
  width: 14px;
  height: 14px;
  border: 2px solid rgba(0, 180, 255, 0.2);
  border-top-color: #00d4ff;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.latency {
  margin-left: auto;
  font-family: 'Orbitron', monospace;
  font-size: 11px;
  color: #00d4ff;
}

.zone-details {
  max-height: 300px;
  overflow-y: auto;
}

.zone-detail-row {
  display: grid;
  grid-template-columns: 1fr 0.6fr 0.6fr;
  gap: 8px;
  padding: 7px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.03);
  font-size: 11px;
  cursor: pointer;
  transition: background 0.15s;
}

.zone-detail-row:hover {
  background: rgba(0, 180, 255, 0.08);
}

.zone-detail-row.header {
  background: rgba(255, 255, 255, 0.02);
  color: rgba(140, 180, 220, 0.5);
  cursor: default;
  font-size: 10px;
  letter-spacing: 1px;
}

.zone-detail-row.header:hover {
  background: rgba(255, 255, 255, 0.02);
}

.mmsi {
  font-family: 'Orbitron', monospace;
  color: #00d4ff;
}

.sog {
  color: #00ff88;
  text-align: right;
}

.cog {
  color: rgba(180, 200, 220, 0.7);
  text-align: right;
}

.zone-more {
  padding: 8px 16px;
  text-align: center;
  font-size: 11px;
  color: rgba(140, 180, 220, 0.4);
  background: rgba(255, 255, 255, 0.02);
}

.cache-info {
  padding: 8px 16px;
  border-top: 1px solid rgba(0, 180, 255, 0.1);
}

.cache-badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 3px;
  font-size: 10px;
  letter-spacing: 1px;
  font-weight: 700;
}

.cache-badge.hit {
  background: rgba(0, 255, 136, 0.1);
  color: #00ff88;
  border: 1px solid rgba(0, 255, 136, 0.3);
}

.cache-badge.miss {
  background: rgba(255, 149, 0, 0.1);
  color: #ff9500;
  border: 1px solid rgba(255, 149, 0, 0.3);
}
</style>
