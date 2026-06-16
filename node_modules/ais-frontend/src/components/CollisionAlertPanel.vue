<template>
  <div class="cpa-panel" :class="{ 'has-alerts': alerts.length > 0 }">
    <div class="cpa-header">
      <span class="cpa-title">碰撞预警 CPA/TCPA</span>
      <span class="cpa-count" :class="severityClass">{{ alerts.length }}</span>
    </div>

    <div class="cpa-severity-bar" v-if="cpaStats.totalAlerts > 0">
      <div class="severity-item critical" v-if="cpaStats.critical > 0">
        <span class="severity-dot"></span>
        <span>{{ cpaStats.critical }} 危急</span>
      </div>
      <div class="severity-item danger" v-if="cpaStats.danger > 0">
        <span class="severity-dot"></span>
        <span>{{ cpaStats.danger }} 危险</span>
      </div>
      <div class="severity-item warning" v-if="cpaStats.warning > 0">
        <span class="severity-dot"></span>
        <span>{{ cpaStats.warning }} 警告</span>
      </div>
    </div>

    <div class="cpa-empty" v-if="alerts.length === 0">
      <span class="empty-icon">◎</span>
      <span>暂无碰撞风险</span>
    </div>

    <div class="cpa-alerts" v-else>
      <div
        v-for="alert in displayAlerts"
        :key="`${alert.mmsiA}-${alert.mmsiB}`"
        class="alert-row"
        :class="alert.severity"
        @click="onAlertClick(alert)"
      >
        <div class="alert-ships">
          <span class="ship-mmsi" @click.stop="selectVessel(alert.mmsiA)">{{ alert.mmsiA }}</span>
          <span class="alert-connector">⇄</span>
          <span class="ship-mmsi" @click.stop="selectVessel(alert.mmsiB)">{{ alert.mmsiB }}</span>
        </div>
        <div class="alert-metrics">
          <div class="metric">
            <span class="metric-label">CPA</span>
            <span class="metric-value" :class="cpaClass(alert.cpa)">{{ alert.cpa?.toFixed(3) }} NM</span>
          </div>
          <div class="metric">
            <span class="metric-label">TCPA</span>
            <span class="metric-value" :class="tcpaClass(alert.tcpaMin)">{{ alert.tcpaMin?.toFixed(1) }} min</span>
          </div>
        </div>
        <div class="alert-meta">
          <span class="severity-badge" :class="alert.severity">
            {{ severityLabel(alert.severity) }}
          </span>
        </div>
      </div>
      <div class="alert-more" v-if="alerts.length > 10">
        等 {{ alerts.length }} 对碰撞风险
      </div>
    </div>

    <div class="cpa-config">
      <div class="config-row">
        <span class="config-label">安全半径</span>
        <span class="config-value">{{ safetyRadius }} NM</span>
      </div>
      <div class="config-row">
        <span class="config-label">TCPA阈值</span>
        <span class="config-value">{{ tcpaThreshold }} min</span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { collisionAlerts, cpaStats, selectVessel } from '../store/ais-store.js'
import { fetchCollisionAlerts } from '../services/ais-api.js'

const safetyRadius = ref(0.5)
const tcpaThreshold = ref(15)
let refreshTimer = null

const alerts = computed(() => collisionAlerts.value || [])

const displayAlerts = computed(() => {
  return alerts.value.slice(0, 10)
})

const severityClass = computed(() => {
  if (cpaStats.value.critical > 0) return 'critical'
  if (cpaStats.value.danger > 0) return 'danger'
  if (cpaStats.value.warning > 0) return 'warning'
  return ''
})

function cpaClass(cpa) {
  if (cpa < 0.1) return 'critical'
  if (cpa < 0.25) return 'danger'
  return 'warning'
}

function tcpaClass(tcpaMin) {
  if (tcpaMin < 5) return 'critical'
  if (tcpaMin < 10) return 'danger'
  return 'warning'
}

function severityLabel(severity) {
  const map = { critical: '危急', danger: '危险', warning: '警告' }
  return map[severity] || severity
}

function onAlertClick(alert) {
  selectVessel(alert.mmsiA)
}

async function refresh() {
  try {
    const data = await fetchCollisionAlerts()
    if (data) {
      collisionAlerts.value = data.alerts || []
      if (data.stats) {
        cpaStats.value = data.stats
        if (data.stats.cpaThreshold) safetyRadius.value = data.stats.cpaThreshold
        if (data.stats.tcpaThreshold) tcpaThreshold.value = data.stats.tcpaThreshold
      }
    }
  } catch {}
}

onMounted(() => {
  refresh()
  refreshTimer = setInterval(refresh, 3000)
})

onUnmounted(() => {
  if (refreshTimer) clearInterval(refreshTimer)
})
</script>

<style scoped>
.cpa-panel {
  width: 280px;
  background: rgba(8, 14, 30, 0.92);
  border: 1px solid rgba(0, 180, 255, 0.2);
  border-radius: 8px;
  backdrop-filter: blur(12px);
  overflow: hidden;
  transition: border-color 0.3s;
}

.cpa-panel.has-alerts {
  border-color: rgba(255, 60, 60, 0.4);
  box-shadow: 0 0 20px rgba(255, 40, 40, 0.1);
}

.cpa-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
  border-bottom: 1px solid rgba(0, 180, 255, 0.15);
}

.cpa-title {
  font-size: 13px;
  font-weight: 700;
  color: #ff4444;
  letter-spacing: 2px;
}

.cpa-count {
  font-family: 'Orbitron', monospace;
  font-size: 16px;
  font-weight: 700;
  color: #888;
  text-shadow: none;
  transition: all 0.3s;
}

.cpa-count.critical {
  color: #ff2222;
  text-shadow: 0 0 12px rgba(255, 34, 34, 0.6);
  animation: pulse-count 0.8s ease-in-out infinite;
}

.cpa-count.danger {
  color: #ff8800;
  text-shadow: 0 0 8px rgba(255, 136, 0, 0.4);
}

.cpa-count.warning {
  color: #ffcc00;
  text-shadow: 0 0 8px rgba(255, 204, 0, 0.3);
}

@keyframes pulse-count {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}

.cpa-severity-bar {
  display: flex;
  gap: 12px;
  padding: 8px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
}

.severity-item {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
}

.severity-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.severity-item.critical .severity-dot { background: #ff2222; box-shadow: 0 0 6px #ff2222; }
.severity-item.danger .severity-dot { background: #ff8800; box-shadow: 0 0 6px #ff8800; }
.severity-item.warning .severity-dot { background: #ffcc00; box-shadow: 0 0 6px #ffcc00; }

.severity-item.critical { color: #ff4444; }
.severity-item.danger { color: #ff9900; }
.severity-item.warning { color: #ffcc00; }

.cpa-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 24px 16px;
  color: rgba(140, 180, 220, 0.4);
  font-size: 12px;
}

.empty-icon {
  font-size: 16px;
}

.cpa-alerts {
  max-height: 320px;
  overflow-y: auto;
}

.alert-row {
  padding: 10px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.03);
  cursor: pointer;
  transition: background 0.15s;
}

.alert-row:hover {
  background: rgba(255, 60, 60, 0.06);
}

.alert-row.critical {
  border-left: 3px solid #ff2222;
  background: rgba(255, 20, 20, 0.04);
}

.alert-row.danger {
  border-left: 3px solid #ff8800;
}

.alert-row.warning {
  border-left: 3px solid #ffcc00;
}

.alert-ships {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
}

.ship-mmsi {
  font-family: 'Orbitron', monospace;
  font-size: 11px;
  color: #00d4ff;
  cursor: pointer;
  transition: color 0.15s;
}

.ship-mmsi:hover {
  color: #66e8ff;
}

.alert-connector {
  color: rgba(255, 60, 60, 0.6);
  font-size: 12px;
}

.alert-metrics {
  display: flex;
  gap: 16px;
  margin-bottom: 4px;
}

.metric {
  display: flex;
  align-items: center;
  gap: 4px;
}

.metric-label {
  font-size: 10px;
  color: rgba(140, 180, 220, 0.5);
  letter-spacing: 1px;
}

.metric-value {
  font-family: 'Orbitron', monospace;
  font-size: 12px;
  font-weight: 700;
}

.metric-value.critical { color: #ff2222; }
.metric-value.danger { color: #ff8800; }
.metric-value.warning { color: #ffcc00; }

.alert-meta {
  display: flex;
  align-items: center;
}

.severity-badge {
  padding: 1px 6px;
  border-radius: 3px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 1px;
}

.severity-badge.critical {
  background: rgba(255, 20, 20, 0.2);
  color: #ff4444;
  border: 1px solid rgba(255, 20, 20, 0.4);
  animation: pulse-badge 0.6s ease-in-out infinite;
}

.severity-badge.danger {
  background: rgba(255, 136, 0, 0.15);
  color: #ff9900;
  border: 1px solid rgba(255, 136, 0, 0.3);
}

.severity-badge.warning {
  background: rgba(255, 204, 0, 0.1);
  color: #ffcc00;
  border: 1px solid rgba(255, 204, 0, 0.25);
}

@keyframes pulse-badge {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.6; }
}

.alert-more {
  padding: 8px 16px;
  text-align: center;
  font-size: 11px;
  color: rgba(255, 100, 100, 0.4);
  background: rgba(255, 40, 40, 0.03);
}

.cpa-config {
  padding: 10px 16px;
  border-top: 1px solid rgba(0, 180, 255, 0.1);
}

.config-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 2px 0;
}

.config-label {
  font-size: 10px;
  color: rgba(140, 180, 220, 0.4);
  letter-spacing: 1px;
}

.config-value {
  font-family: 'Orbitron', monospace;
  font-size: 11px;
  color: rgba(180, 200, 220, 0.6);
}
</style>
