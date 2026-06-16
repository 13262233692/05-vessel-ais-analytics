<template>
  <header class="header">
    <div class="header-left">
      <div class="logo-icon">⚓</div>
      <div class="title-block">
        <h1 class="title">船舶轨迹监控系统</h1>
        <p class="subtitle">海事局 AIS 实时监控平台</p>
      </div>
    </div>
    <div class="header-center">
      <div class="clock">{{ currentTime }}</div>
    </div>
    <div class="header-right">
      <div class="status-item">
        <span class="status-dot" :class="{ connected: wsConnected }"></span>
        <span>{{ wsConnected ? '已连接' : '断开中' }}</span>
      </div>
      <div class="status-item vessel-count">
        <span class="count-num">{{ vesselCount }}</span>
        <span class="count-label">在线船舶</span>
      </div>
    </div>
  </header>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { vessels } from '../store/ais-store.js'

const currentTime = ref('')
const wsConnected = ref(true)
let timer = null

const vesselCount = computed(() => vessels.size)

function updateTime() {
  const now = new Date()
  currentTime.value = now.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
}

onMounted(() => {
  updateTime()
  timer = setInterval(updateTime, 1000)
})

onUnmounted(() => {
  if (timer) clearInterval(timer)
})
</script>

<style scoped>
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 64px;
  padding: 0 24px;
  background: linear-gradient(180deg, rgba(8, 14, 30, 0.95) 0%, rgba(8, 14, 30, 0.7) 100%);
  border-bottom: 1px solid rgba(0, 180, 255, 0.2);
  backdrop-filter: blur(12px);
}

.header-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.logo-icon {
  font-size: 28px;
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 120, 255, 0.15);
  border: 1px solid rgba(0, 180, 255, 0.3);
  border-radius: 8px;
}

.title {
  font-family: 'Noto Sans SC', sans-serif;
  font-size: 20px;
  font-weight: 700;
  background: linear-gradient(90deg, #00d4ff, #0098ff);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  letter-spacing: 2px;
}

.subtitle {
  font-size: 11px;
  color: rgba(140, 180, 220, 0.6);
  letter-spacing: 3px;
  margin-top: 2px;
}

.header-center {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
}

.clock {
  font-family: 'Orbitron', monospace;
  font-size: 22px;
  font-weight: 400;
  color: #00d4ff;
  text-shadow: 0 0 12px rgba(0, 212, 255, 0.4);
  letter-spacing: 2px;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 24px;
}

.status-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: rgba(180, 200, 220, 0.8);
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #ff4444;
  box-shadow: 0 0 6px rgba(255, 68, 68, 0.6);
}

.status-dot.connected {
  background: #00ff88;
  box-shadow: 0 0 6px rgba(0, 255, 136, 0.6);
}

.vessel-count {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.count-num {
  font-family: 'Orbitron', monospace;
  font-size: 22px;
  font-weight: 700;
  color: #00ff88;
  text-shadow: 0 0 10px rgba(0, 255, 136, 0.4);
}

.count-label {
  font-size: 12px;
  color: rgba(140, 180, 220, 0.6);
}
</style>
