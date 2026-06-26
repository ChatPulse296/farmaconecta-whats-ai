import axios from 'axios'

const BASE_URL = process.env.EVOLUTION_API_URL!
const API_KEY  = process.env.EVOLUTION_API_KEY!
const INSTANCE = process.env.EVOLUTION_INSTANCE_NAME!

export async function sendText(to: string, text: string): Promise<void> {
  const phone = to.replace('@s.whatsapp.net', '').replace(/\D/g, '')
  await axios.post(
    `${BASE_URL}/message/sendText/${INSTANCE}`,
    { number: phone, text },
    { headers: { apikey: API_KEY }, timeout: 10_000 }
  )
}