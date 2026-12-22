import { NextRequest, NextResponse } from 'next/server'
import sharp from 'sharp'
import { ImageInputError, parseImageDataUrl } from '@/lib/image-data'
import { enforceRateLimit, readLimitedJson, requestActor, RequestLimitError } from '@/lib/request-limits'

const MAX_OUTPUT_BYTES = 2 * 1024 * 1024

export async function POST(request: NextRequest) {
  try {
    const { image } = await readLimitedJson(request, 3 * 1024 * 1024)
    const { buffer } = parseImageDataUrl(image)
    const apiKey = process.env.FAPIHUB_API_KEY
    if (!apiKey) return NextResponse.json({ error: 'La eliminación de fondo no está disponible' }, { status: 503 })
    // Registration uses this before login, so apply an ingress-verified IP limit.
    await enforceRateLimit('remove-bg:ip', requestActor(request), 12, 15 * 60 * 1000)
    const normalized = await sharp(buffer, { limitInputPixels: 16_000_000 })
      .rotate().resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' }).jpeg({ quality: 90 }).toBuffer()
      .catch(() => { throw new ImageInputError(415, 'No se pudo abrir la imagen. Probá con PNG, JPEG o WebP.') })
    const formData = new FormData()
    formData.append('image', new Blob([Uint8Array.from(normalized)], { type: 'image/jpeg' }), 'photo.jpg')

    const response = await fetch('https://fapihub.com/v2/rembg/', {
      method: 'POST',
      headers: {
        ApiKey: apiKey,
      },
      body: formData,
      signal: AbortSignal.timeout(12_000),
    })

    if (!response.ok) {
      await response.body?.cancel().catch(() => {})
      console.warn('remove_bg.provider_rejected', { status: response.status })
      const status = response.status === 415 ? 415 : response.status === 429 ? 503 : 502
      return NextResponse.json({ error: 'No se pudo quitar el fondo. Podés continuar con la imagen original.' }, { status })
    }

    const chunks: Uint8Array[] = []
    let bytes = 0
    if (!response.body) throw new Error('empty_provider_response')
    const reader = response.body.getReader()
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        bytes += value.length
        if (bytes > MAX_OUTPUT_BYTES) {
          await reader.cancel()
          throw new Error('provider_response_too_large')
        }
        chunks.push(value)
      }
    } finally { reader.releaseLock() }
    const png = await sharp(Buffer.concat(chunks), { limitInputPixels: 4_000_000 }).png().toBuffer()
    if (png.length > MAX_OUTPUT_BYTES) throw new Error('normalized_output_too_large')
    const dataUrl = `data:image/png;base64,${png.toString('base64')}`

    return NextResponse.json({ image: dataUrl }, { status: 200 })
  } catch (error) {
    if (error instanceof ImageInputError || error instanceof RequestLimitError) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error('remove_bg.failed', { kind: error instanceof Error ? error.name : 'Unknown' })
    return NextResponse.json(
      { error: 'No se pudo quitar el fondo. Podés continuar con la imagen original.' },
      { status: error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name) ? 504 : 502 }
    )
  }
}
