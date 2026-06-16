<template>
  <div class="detail" v-if="vessel">
    <div class="detail-header">
      <span class="detail-title">船舶详情</span>
      <button class="close-btn" @click="close">×</button>
    </div>
    <div class="detail-body">
      <div class="detail-row primary">
        <span class="label">MMSI</span>
        <span class="value mmsi">{{ vessel.mmsi }}</span>
      </div>
      <div class="detail-row">
        <span class="label">经度</span>
        <span class="value">{{ formatCoord(vessel.longitude, false) }}</span>
      </div>
      <div class="detail-row">
        <span class="label">纬度</span>
        <span class="value">{{ formatCoord(vessel.latitude, true) }}</span>
      </div>
      <div class="detail-row">
        <span class="label">航速</span>
        <span class="value speed">{{ formatSpeed(vessel.sog) }}</span>
      </div>
      <div class="detail-row">
        <span class="label">航向</span>
        <span class="value">{{ vessel.cog ? vessel.cog.toFixed(1) + '°' : '--' }}</span>
      </div>
      <div class="detail-row">
        <span class="label">艏向</span>
        <span class="value">{{ vessel.heading !== null ? vessel.heading + '°' : '--' }}</span>
      </div>
      <div class="detail-row">
        <span class="label">航行状态</span>
        <span class="value">{{ navStatusText }}</span>
      </div>
      <div class="detail-row">
        <span class="label">更新时间</span>
        <span class="value time">{{ formatTime(vessel.timestamp) }}</span>
      </div>
    </div>
    <div class="trajectory-section">
      <button class="trajectory-btn" @click="loadTrajectory" :disabled="loadingTrajectory">
        {{ loadingTrajectory ? '加载中...' : '查看轨迹' }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { selectedVessel, vessels, clearSelection, setTrajectory } from '../store/ais-store.js'
import { fetchVesselTrajectory } from '../services/ais-api.js'
import { formatCoordinate, formatSpeed, formatTime } from '../utils/map-utils.js'

const NAV_STATUS_TEXT = [
  '航行中', '锚泊', '失控', '操纵受限',
  '吃水受限', '系泊', '搁浅', '捕鱼中',
  '帆船航行', '高速船', '地效翼船', '保留',
  '保留', '保留', '保留', '未定义',
]

const loadingTrajectory = ref(false)

const vessel = computed(() => {
  if (!selectedVessel.value) return null
  return vessels.get(selectedVessel.value)
})

const navStatusText = computed(() => {
  if (!vessel.value) return '--'
  return NAV_STATUS_TEXT[vessel.value.navStatus] || '未知'
})

function formatCoord(deg, isLat) {
  return formatCoordinate(deg, isLat)
}

function close() {
  clearSelection()
}

async function loadTrajectory() {
  if (!selectedVessel.value) return
  loadingTrajectory.value = true
  try {
    const data = await fetchVesselTrajectory(selectedVessel.value)
    setTrajectory(data)
  } finally {
    loadingTrajectory.value = false
  }
}
</script>

<style scoped>
.detail {
  width: 260px;
  background: rgba(8, 14, 30, 0.92);
  border: 1px solid rgba(0, 180, 255, 0.2);
  border-radius: 8px;
  backdrop-filter: blur(12px);
  overflow: hidden;
}

.detail-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
  border-bottom: 1px solid rgba(0, 180, 255, 0.15);
}

.detail-title {
  font-size: 13px;
  font-weight: 700;
  color: #00d4ff;
  letter-spacing: 2px;
}

.close-btn {
  background: none;
  border: none;
  color: rgba(180, 200, 220, 0.6);
  font-size: 18px;
  cursor: pointer;
  padding: 0 4px;
  line-height: 1;
}

.close-btn:hover {
  color: #ff4444;
}

.detail-body {
  padding: 12px 16px;
}

.detail-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 6px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.04);
}

.detail-row:last-child {
  border-bottom: none;
}

.detail-row.primary {
  padding: 10px 0;
}

.label {
  font-size: 12px;
  color: rgba(140, 180, 220, 0.5);
}

.value {
  font-size: 13px;
  color: #e0e8f0;
  font-family: 'Orbitron', monospace;
  font-size: 12px;
}

.value.mmsi {
  color: #00d4ff;
  font-size: 14px;
  font-weight: 700;
}

.value.speed {
  color: #00ff88;
}

.value.time {
  font-size: 11px;
  color: rgba(180, 200, 220, 0.7);
}

.trajectory-section {
  padding: 12px 16px;
  border-top: 1px solid rgba(0, 180, 255, 0.15);
}

.trajectory-btn {
  width: 100%;
  padding: 8px;
  background: rgba(0, 120, 255, 0.15);
  border: 1px solid rgba(0, 180, 255, 0.3);
  border-radius: 6px;
  color: #00d4ff;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.2s;
  font-family: 'Noto Sans SC', sans-serif;
}

.trajectory-btn:hover:not(:disabled) {
  background: rgba(0, 120, 255, 0.25);
  border-color: rgba(0, 180, 255, 0.5);
}

.trajectory-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
