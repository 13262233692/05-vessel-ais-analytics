<template>
  <div class="stats">
    <div class="stats-title">实时统计</div>
    <div class="stat-grid">
      <div class="stat-card">
        <div class="stat-value">{{ stats.totalVessels }}</div>
        <div class="stat-label">已登记船舶</div>
      </div>
      <div class="stat-card active">
        <div class="stat-value">{{ stats.activeVessels }}</div>
        <div class="stat-label">活跃船舶</div>
      </div>
      <div class="stat-card port">
        <div class="stat-value">{{ stats.portVessels }}</div>
        <div class="stat-label">港口船舶</div>
      </div>
    </div>
    <div class="port-list" v-if="stats.portCounts">
      <div class="port-list-title">港口分布</div>
      <div class="port-item" v-for="(count, name) in stats.portCounts" :key="name">
        <span class="port-name">{{ name }}</span>
        <div class="port-bar-bg">
          <div class="port-bar" :style="{ width: barWidth(count) + '%' }"></div>
        </div>
        <span class="port-count">{{ count }}</span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { stats } from '../store/ais-store.js'

function barWidth(count) {
  const max = Math.max(1, ...Object.values(stats.value.portCounts || {}))
  return Math.max(2, (count / max) * 100)
}
</script>

<style scoped>
.stats {
  width: 240px;
  background: rgba(8, 14, 30, 0.88);
  border: 1px solid rgba(0, 180, 255, 0.15);
  border-radius: 8px;
  padding: 16px;
  backdrop-filter: blur(12px);
}

.stats-title {
  font-size: 13px;
  font-weight: 700;
  color: #00d4ff;
  letter-spacing: 2px;
  margin-bottom: 12px;
  padding-bottom: 8px;
  border-bottom: 1px solid rgba(0, 180, 255, 0.15);
}

.stat-grid {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 8px;
  margin-bottom: 16px;
}

.stat-card {
  text-align: center;
  padding: 8px 4px;
  background: rgba(255, 255, 255, 0.03);
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.05);
}

.stat-value {
  font-family: 'Orbitron', monospace;
  font-size: 18px;
  font-weight: 700;
  color: #e0e8f0;
}

.stat-card.active .stat-value {
  color: #00ff88;
}

.stat-card.port .stat-value {
  color: #ffaa00;
}

.stat-label {
  font-size: 10px;
  color: rgba(140, 180, 220, 0.5);
  margin-top: 4px;
}

.port-list-title {
  font-size: 11px;
  color: rgba(140, 180, 220, 0.6);
  margin-bottom: 8px;
  letter-spacing: 1px;
}

.port-item {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.port-name {
  font-size: 11px;
  color: rgba(180, 200, 220, 0.7);
  width: 60px;
  flex-shrink: 0;
}

.port-bar-bg {
  flex: 1;
  height: 4px;
  background: rgba(255, 255, 255, 0.06);
  border-radius: 2px;
  overflow: hidden;
}

.port-bar {
  height: 100%;
  background: linear-gradient(90deg, #0098ff, #00d4ff);
  border-radius: 2px;
  transition: width 0.5s ease;
}

.port-count {
  font-family: 'Orbitron', monospace;
  font-size: 11px;
  color: #00d4ff;
  width: 28px;
  text-align: right;
  flex-shrink: 0;
}
</style>
