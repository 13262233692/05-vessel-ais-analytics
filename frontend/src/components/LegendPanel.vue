<template>
  <div class="legend">
    <div class="legend-title">图例</div>
    <div class="legend-items">
      <div class="legend-item" v-for="item in items" :key="item.label">
        <span class="legend-dot" :style="{ background: item.color }"></span>
        <span class="legend-label">{{ item.label }}</span>
      </div>
    </div>
    <div class="legend-section">
      <div class="legend-subtitle">航向箭头</div>
      <div class="arrow-demo">
        <svg width="40" height="40" viewBox="0 0 40 40">
          <line x1="20" y1="32" x2="20" y2="12" stroke="#00d4ff" stroke-width="2" />
          <polygon points="20,6 16,14 24,14" fill="#00d4ff" />
        </svg>
        <span class="legend-label">艏向方向</span>
      </div>
    </div>
  </div>
</template>

<script setup>
const items = [
  { color: '#00ff88', label: '航行中' },
  { color: '#ffaa00', label: '锚泊' },
  { color: '#ff4444', label: '失控' },
  { color: '#ff8800', label: '操纵受限' },
  { color: '#ffcc00', label: '吃水受限' },
  { color: '#00aaff', label: '系泊' },
  { color: '#88ff00', label: '捕鱼中' },
  { color: '#00ffcc', label: '帆船航行' },
]
</script>

<style scoped>
.legend {
  background: rgba(8, 14, 30, 0.88);
  border: 1px solid rgba(0, 180, 255, 0.15);
  border-radius: 8px;
  padding: 12px 16px;
  backdrop-filter: blur(12px);
  min-width: 140px;
}

.legend-title {
  font-size: 12px;
  font-weight: 700;
  color: #00d4ff;
  letter-spacing: 2px;
  margin-bottom: 10px;
  padding-bottom: 6px;
  border-bottom: 1px solid rgba(0, 180, 255, 0.15);
}

.legend-items {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 8px;
}

.legend-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  box-shadow: 0 0 4px currentColor;
}

.legend-label {
  font-size: 11px;
  color: rgba(180, 200, 220, 0.7);
}

.legend-section {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid rgba(0, 180, 255, 0.1);
}

.legend-subtitle {
  font-size: 11px;
  color: rgba(140, 180, 220, 0.5);
  margin-bottom: 6px;
}

.arrow-demo {
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
