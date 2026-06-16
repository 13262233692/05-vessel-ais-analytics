<template>
  <div ref="mapContainer" class="map"></div>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { Deck } from '@deck.gl/core'
import { ScatterplotLayer, PathLayer, PolygonLayer } from '@deck.gl/layers'
import { vessels, selectedVessel, trajectory, selectVessel, activeWarningZone, warningZoneVessels, collisionAlerts } from '../store/ais-store.js'
import { CHINA_PORTS } from '../utils/port-data.js'
import { getVesselColor, getVesselSize, headingToArrow } from '../utils/map-utils.js'

const mapContainer = ref(null)
let deck = null
let updateTimer = null
let lastUpdate = 0
const UPDATE_INTERVAL = 500

const INITIAL_VIEW = {
  longitude: 121.47,
  latitude: 31.0,
  zoom: 5,
  pitch: 0,
  bearing: 0,
  minZoom: 2,
  maxZoom: 18,
}

const PORT_POLYGONS = CHINA_PORTS.map(port => ({
  name: port.name,
  polygon: port.polygon,
  center: port.center,
}))

function getVesselData() {
  const arr = []
  vessels.forEach((v) => {
    arr.push({
      position: [v.longitude, v.latitude],
      mmsi: v.mmsi,
      sog: v.sog,
      cog: v.cog,
      heading: v.heading,
      navStatus: v.navStatus,
      timestamp: v.timestamp,
    })
  })
  return arr
}

function getArrowData() {
  const arr = []
  vessels.forEach((v) => {
    if (v.heading === null && v.heading !== 0) return
    const arrow = headingToArrow(v.heading, 0.02)
    if (!arrow) return
    arr.push({
      path: [
        [v.longitude, v.latitude],
        [v.longitude + arrow.dx, v.latitude + arrow.dy],
      ],
      mmsi: v.mmsi,
      navStatus: v.navStatus,
    })
  })
  return arr
}

function getTrajectoryData() {
  if (trajectory.value.length < 2) return []
  return [{
    path: trajectory.value.map(p => [p.longitude, p.latitude]),
    mmsi: selectedVessel.value,
  }]
}

function getSelectedVesselPosition() {
  if (!selectedVessel.value) return null
  const v = vessels.get(selectedVessel.value)
  if (!v) return null
  return { position: [v.longitude, v.latitude], mmsi: v.mmsi }
}

function getCollisionVesselData() {
  const alerts = collisionAlerts.value || []
  const seen = new Map()
  for (const a of alerts) {
    if (!seen.has(a.mmsiA)) {
      seen.set(a.mmsiA, { position: a.posA, mmsi: a.mmsiA, severity: a.severity })
    } else {
      const prev = seen.get(a.mmsiA)
      if (a.severity === 'critical' || (a.severity === 'danger' && prev.severity !== 'critical')) {
        seen.set(a.mmsiA, { position: a.posA, mmsi: a.mmsiA, severity: a.severity })
      }
    }
    if (!seen.has(a.mmsiB)) {
      seen.set(a.mmsiB, { position: a.posB, mmsi: a.mmsiB, severity: a.severity })
    } else {
      const prev = seen.get(a.mmsiB)
      if (a.severity === 'critical' || (a.severity === 'danger' && prev.severity !== 'critical')) {
        seen.set(a.mmsiB, { position: a.posB, mmsi: a.mmsiB, severity: a.severity })
      }
    }
  }
  return Array.from(seen.values())
}

function colorHexToRgb(hex) {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ]
}

function buildLayers() {
  const vesselData = getVesselData()
  const arrowData = getArrowData()
  const trajData = getTrajectoryData()
  const selPos = getSelectedVesselPosition()
  const zoom = deck ? deck.viewState?.zoom : 5
  const now = Date.now()
  const flashPhase = Math.sin(now / 300) * 0.5 + 0.5

  const layers = [
    new PolygonLayer({
      id: 'port-zones',
      data: PORT_POLYGONS,
      getPolygon: d => d.polygon,
      filled: true,
      stroked: true,
      getFillColor: [0, 120, 255, 15],
      getLineColor: [0, 180, 255, 80],
      getLineWidth: 2,
      lineWidthMinPixels: 1,
      pickable: true,
    }),

    new PolygonLayer({
      id: 'warning-zone',
      data: activeWarningZone?.value ? [activeWarningZone.value] : [],
      getPolygon: d => d.polygon,
      filled: true,
      stroked: true,
      getFillColor: [255, 60, 60, 25],
      getLineColor: [255, 80, 80, 200],
      getLineWidth: 3,
      lineWidthMinPixels: 2,
      pickable: false,
    }),

    new ScatterplotLayer({
      id: 'vessels',
      data: vesselData,
      getPosition: d => d.position,
      getRadius: d => getVesselSize(d.sog, zoom) * 50,
      radiusMinPixels: 2,
      radiusMaxPixels: 12,
      getFillColor: d => {
        const rgb = colorHexToRgb(getVesselColor(d.navStatus))
        return [...rgb, 220]
      },
      pickable: true,
      onClick: (info) => {
        if (info.object) {
          selectVessel(info.object.mmsi)
        }
      },
      updateTriggers: {
        getRadius: [zoom],
      },
    }),

    new ScatterplotLayer({
      id: 'warning-vessels',
      data: warningZoneVessels?.value || [],
      getPosition: d => [d.longitude, d.latitude],
      getRadius: 80,
      radiusMinPixels: 4,
      radiusMaxPixels: 16,
      getFillColor: [255, 80, 80, 220],
      stroked: true,
      getLineColor: [255, 200, 0, 255],
      getLineWidth: 2,
      lineWidthMinPixels: 1,
      pickable: true,
      onClick: (info) => {
        if (info.object) {
          selectVessel(info.object.mmsi)
        }
      },
    }),

    new PathLayer({
      id: 'collision-lines',
      data: (collisionAlerts.value || []).filter(a => a.collisionPoint).map(a => ({
        path: [a.posA, a.collisionPoint, a.posB],
        severity: a.severity,
        cpa: a.cpa,
        tcpaMin: a.tcpaMin,
        mmsiA: a.mmsiA,
        mmsiB: a.mmsiB,
      })),
      getPath: d => d.path,
      getWidth: 2,
      widthMinPixels: 2,
      widthMaxPixels: 4,
      getColor: d => {
        if (d.severity === 'critical') return [255, 40, 40, 200]
        if (d.severity === 'danger') return [255, 120, 0, 180]
        return [255, 200, 0, 160]
      },
      dashArray: [4, 4],
      dashJustified: true,
      pickable: true,
    }),

    new ScatterplotLayer({
      id: 'collision-vessels-glow',
      data: getCollisionVesselData(),
      getPosition: d => d.position,
      getRadius: d => d.severity === 'critical' ? 500 : 300,
      radiusMinPixels: 12,
      radiusMaxPixels: 30,
      getFillColor: d => {
        const alpha = Math.round(80 + 175 * flashPhase)
        if (d.severity === 'critical') return [255, 0, 0, alpha]
        if (d.severity === 'danger') return [255, 100, 0, alpha]
        return [255, 200, 0, alpha]
      },
      stroked: true,
      getLineColor: d => {
        if (d.severity === 'critical') return [255, 50, 50, 255]
        if (d.severity === 'danger') return [255, 150, 0, 255]
        return [255, 220, 0, 255]
      },
      getLineWidth: 2,
      lineWidthMinPixels: 2,
      pickable: false,
      updateTriggers: {
        getFillColor: [flashPhase],
      },
    }),

    new ScatterplotLayer({
      id: 'collision-points',
      data: (collisionAlerts.value || [])
        .filter(a => a.collisionPoint)
        .map(a => ({
          position: a.collisionPoint,
          severity: a.severity,
          cpa: a.cpa,
          tcpaMin: a.tcpaMin,
        })),
      getPosition: d => d.position,
      getRadius: 200,
      radiusMinPixels: 6,
      radiusMaxPixels: 14,
      getFillColor: [255, 0, 0, Math.round(150 + 105 * flashPhase)],
      stroked: true,
      getLineColor: [255, 255, 255, 200],
      getLineWidth: 1,
      lineWidthMinPixels: 1,
      pickable: true,
      updateTriggers: {
        getFillColor: [flashPhase],
      },
    }),

    new PathLayer({
      id: 'heading-arrows',
      data: arrowData,
      getPath: d => d.path,
      getWidth: 1.5,
      widthMinPixels: 1,
      widthMaxPixels: 3,
      getColor: d => {
        const rgb = colorHexToRgb(getVesselColor(d.navStatus))
        return [...rgb, 180]
      },
      capRounded: true,
      visible: zoom >= 6,
    }),

    new PathLayer({
      id: 'trajectory',
      data: trajData,
      getPath: d => d.path,
      getWidth: 3,
      widthMinPixels: 2,
      widthMaxPixels: 5,
      getColor: [255, 100, 50, 200],
      dashArray: [6, 3],
      dashJustified: true,
      capRounded: true,
    }),
  ]

  if (selPos) {
    layers.push(
      new ScatterplotLayer({
        id: 'selected-vessel',
        data: [selPos],
        getPosition: d => d.position,
        getRadius: 300,
        radiusMinPixels: 8,
        radiusMaxPixels: 20,
        getFillColor: [255, 255, 255, 255],
        stroked: true,
        getLineColor: [0, 212, 255, 255],
        getLineWidth: 2,
        lineWidthMinPixels: 2,
        pickable: false,
      })
    )
  }

  return layers
}

function scheduleUpdate() {
  const now = Date.now()
  if (now - lastUpdate >= UPDATE_INTERVAL) {
    lastUpdate = now
    if (deck) {
      deck.setProps({ layers: buildLayers() })
    }
  }
}

onMounted(() => {
  deck = new Deck({
    container: mapContainer.value,
    initialViewState: INITIAL_VIEW,
    controller: {
      dragRotate: false,
      touchRotate: false,
      scrollZoom: { speed: 0.02 },
      dragPan: true,
      keyboard: false,
      doubleClickZoom: true,
    },
    getCursor: () => 'crosshair',
    layers: [],
    getTooltip: ({ object }) => {
      if (!object) return null
      if (object.cpa !== undefined && object.tcpaMin !== undefined) {
        return {
          html: `<div style="font-size:12px;color:#e0e8f0;font-family:monospace;">
            <div style="color:#ff4444;font-weight:bold;">⚠ 碰撞预警</div>
            <div>CPA: ${object.cpa?.toFixed(3) || '--'} NM</div>
            <div>TCPA: ${object.tcpaMin?.toFixed(1) || '--'} min</div>
            <div>船A: ${object.mmsiA || '--'}</div>
            <div>船B: ${object.mmsiB || '--'}</div>
          </div>`,
          style: {
            background: 'rgba(60, 8, 8, 0.92)',
            border: '1px solid rgba(255, 40, 40, 0.5)',
            borderRadius: '6px',
            padding: '8px 12px',
          },
        }
      }
      if (object.mmsi) {
        return {
          html: `<div style="font-size:12px;color:#e0e8f0;font-family:monospace;">
            <div style="color:#00d4ff;font-weight:bold;">MMSI: ${object.mmsi}</div>
            ${object.sog !== undefined ? `<div>航速: ${object.sog.toFixed(1)} kn</div>` : ''}
            ${object.cog !== undefined ? `<div>航向: ${object.cog?.toFixed(1) || '--'}°</div>` : ''}
          </div>`,
          style: {
            background: 'rgba(8, 14, 30, 0.92)',
            border: '1px solid rgba(0, 180, 255, 0.3)',
            borderRadius: '6px',
            padding: '8px 12px',
          },
        }
      }
      if (object.name) {
        return {
          html: `<div style="font-size:12px;color:#e0e8f0;font-family:sans-serif;">
            <div style="color:#00d4ff;">${object.name}</div>
          </div>`,
          style: {
            background: 'rgba(8, 14, 30, 0.92)',
            border: '1px solid rgba(0, 180, 255, 0.3)',
            borderRadius: '6px',
            padding: '8px 12px',
          },
        }
      }
      return null
    },
  })

  updateTimer = setInterval(scheduleUpdate, UPDATE_INTERVAL)
})

onUnmounted(() => {
  if (updateTimer) clearInterval(updateTimer)
  if (deck) deck.finalize()
})
</script>

<style scoped>
.map {
  width: 100%;
  height: 100%;
  background: #060a14;
}

:deep(canvas) {
  outline: none;
}
</style>
