import express from 'express'
import webhookRouter from './routes/webhook'
import { conversations } from './services/conversation'

const app  = express()
const PORT = process.env.PORT ?? 3001

app.use(express.json({ limit: '2mb' }))

app.get('/health', (_req, res) => res.json({ ok: true, service: 'farmaconecta-whats-ai' }))
app.use('/webhook', webhookRouter)

// Limpa conversas inativas a cada 15 min
setInterval(() => conversations.cleanup(), 15 * 60 * 1000)

app.listen(PORT, () => {
  console.log(`farmaconecta-whats-ai running on :${PORT}`)
  console.log(`instance: ${process.env.EVOLUTION_INSTANCE_NAME ?? '(not set)'}`)
})