export class ImageInputError extends Error {
  constructor(public readonly status: number, message: string) { super(message) }
}

export function parseImageDataUrl(value: unknown, maxBytes = 2 * 1024 * 1024) {
  if (typeof value !== 'string') throw new ImageInputError(400, 'No se proporcionó una imagen válida')
  if (value.length > Math.ceil(maxBytes / 3) * 4 + 32) throw new ImageInputError(413, 'La imagen supera el tamaño permitido')
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)
  if (!match) throw new ImageInputError(415, 'La imagen debe estar en formato PNG, JPEG o WebP')
  const contentType = match[1]
  const buffer = Buffer.from(match[2], 'base64')
  if (buffer.length > maxBytes) throw new ImageInputError(413, 'La imagen supera el tamaño permitido')
  const png = contentType === 'image/png' && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  const jpeg = contentType === 'image/jpeg' && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
  const webp = contentType === 'image/webp' && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP'
  if (!png && !jpeg && !webp) throw new ImageInputError(415, 'El contenido de la imagen no coincide con su formato')
  return { buffer, contentType, extension: jpeg ? 'jpg' : contentType.split('/')[1] }
}
