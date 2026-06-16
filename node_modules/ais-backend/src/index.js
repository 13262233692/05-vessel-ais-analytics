import { UdpAisReceiver } from './udp-receiver.js'
import { RealtimeService } from './realtime-service.js'
import { db } from './database.js'
import { WS_PORT } from './constants.js'

const realtimeService = new RealtimeService()

const udpReceiver = new UdpAisReceiver(
  (pos) => {
    realtimeService.broadcastPosition(pos)
    db.insertPosition(pos).catch(() => {})
  },
  (staticData) => {
    db.upsertStatic(staticData).catch(() => {})
  }
)

async function main() {
  console.log('========================================')
  console.log('  船舶轨迹监控系统 - AIS Analytics')
  console.log('========================================')

  await db.connect()

  realtimeService.start(WS_PORT)
  udpReceiver.start()

  setInterval(async () => {
    await db.cleanupOldPositions(7)
  }, 3600000)

  setInterval(() => {
    const udpStats = udpReceiver.getStats()
    const wsClients = realtimeService.getClientCount()
    const memPositions = realtimeService.latestPositions.size
    console.log(
      `[Stats] Messages: ${udpStats.messageCount} | Errors: ${udpStats.errorCount} | ` +
      `Sources: ${udpStats.activeSources} | WS Clients: ${wsClients} | In-memory: ${memPositions}`
    )
  }, 30000)

  process.on('SIGINT', async () => {
    console.log('\n[Main] Shutting down...')
    udpReceiver.stop()
    realtimeService.stop()
    await db.disconnect()
    process.exit(0)
  })

  process.on('SIGTERM', async () => {
    udpReceiver.stop()
    realtimeService.stop()
    await db.disconnect()
    process.exit(0)
  })
}

main().catch(console.error)
