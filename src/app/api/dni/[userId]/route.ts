import { db } from '@/lib/db'
import { NextRequest, NextResponse } from 'next/server'
import { consumeTokenIfExpired } from '@/lib/tokens'
import { dniPublicSelect, withoutDniImages } from '@/lib/dni-response'
import { isR2WriteEnabled, uploadDniImage } from '@/lib/r2-dni-images'
import { getSessionUserId } from '@/lib/auth'
import { ImageInputError, parseImageDataUrl } from '@/lib/image-data'
import { readLimitedJson, RequestLimitError } from '@/lib/request-limits'

async function prepareImageUpdate(
  value: unknown,
  userId: string,
  kind: 'foto' | 'firma'
): Promise<{ legacyValue: string | null; storageKey: string | null } | undefined> {
  if (value === undefined) return undefined
  if (value === null) return { legacyValue: null, storageKey: null }
  if (typeof value !== 'string') throw new Error(`El campo ${kind} no es válido`)

  if (isR2WriteEnabled()) {
    const upload = await uploadDniImage(userId, kind, value)
    return { legacyValue: null, storageKey: upload.key }
  }

  return { legacyValue: value, storageKey: null }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ userId: string }> }
) {
  try {
    const { userId } = await params

    if (!userId) {
      return NextResponse.json(
        { error: 'ID de usuario requerido' },
        { status: 400 }
      )
    }

    if (await getSessionUserId(request) !== userId) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const body = await readLimitedJson(request, 4 * 1024 * 1024)

    const {
      nombre, apellido, dniNumero, domicilio, nacimiento,
      fechaEmision, sexo, tramiteNumero, ejemplar, foto, firma,
    } = body
    for (const field of [nombre, apellido, dniNumero, domicilio, nacimiento, fechaEmision, sexo, tramiteNumero, ejemplar]) {
      if (field !== undefined && (typeof field !== 'string' || field.length > 500)) {
        return NextResponse.json({ error: 'Uno de los campos es demasiado largo o no es válido' }, { status: 400 })
      }
    }
    for (const image of [foto, firma]) if (image != null) parseImageDataUrl(image)

    const existingDni = await db.dniData.findUnique({
      where: { userId },
    })

    if (!existingDni) {
      return NextResponse.json(
        { error: 'Datos de DNI no encontrados para este usuario' },
        { status: 404 }
      )
    }

    const [fotoUpdate, firmaUpdate] = await Promise.all([
      prepareImageUpdate(foto, userId, 'foto'),
      prepareImageUpdate(firma, userId, 'firma'),
    ])

    const updatedDni = await db.dniData.update({
      where: { userId },
      data: {
        ...(typeof nombre === 'string' && { nombre }),
        ...(typeof apellido === 'string' && { apellido }),
        ...(typeof dniNumero === 'string' && { dniNumero, userId_value: dniNumero }),
        ...(typeof domicilio === 'string' && { domicilio }),
        ...(typeof nacimiento === 'string' && { nacimiento }),
        ...(typeof fechaEmision === 'string' && { fechaEmision }),
        ...(typeof sexo === 'string' && { sexo }),
        ...(typeof tramiteNumero === 'string' && { tramiteNumero }),
        ...(typeof ejemplar === 'string' && { ejemplar }),
        ...(fotoUpdate && { foto: fotoUpdate.legacyValue, fotoStorageKey: fotoUpdate.storageKey }),
        ...(firmaUpdate && { firma: firmaUpdate.legacyValue, firmaStorageKey: firmaUpdate.storageKey }),
      },
    })

    return NextResponse.json(
      { message: 'Datos actualizados correctamente', dni: withoutDniImages({ dni: updatedDni }).dni },
      { status: 200 }
    )
  } catch (error) {
    if (error instanceof RequestLimitError || error instanceof ImageInputError) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error('Error al actualizar datos de DNI:', error)
    return NextResponse.json(
      { error: 'Error interno del servidor' },
      { status: 500 }
    )
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ userId: string }> }
) {
  try {
    const { userId } = await params

    if (!userId) {
      return NextResponse.json(
        { error: 'ID de usuario requerido' },
        { status: 400 }
      )
    }

    if (await getSessionUserId(request) !== userId) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    // Only consume token when actively using the DNI
    const { isActive, tokensLeft } = await consumeTokenIfExpired(userId)

    if (!isActive) {
      return NextResponse.json(
        { error: 'Cuenta sin tokens disponibles', expired: true, tokens: tokensLeft },
        { status: 403 }
      )
    }

    const dniData = await db.dniData.findUnique({
      where: { userId },
      select: dniPublicSelect,
    })

    if (!dniData) {
      return NextResponse.json(
        { error: 'Datos de DNI no encontrados para este usuario' },
        { status: 404 }
      )
    }

    return NextResponse.json(
      { dni: withoutDniImages({ dni: dniData }).dni, tokens: tokensLeft },
      { status: 200 }
    )
  } catch (error) {
    console.error('Error al obtener datos de DNI:', error)
    return NextResponse.json(
      { error: 'Error interno del servidor' },
      { status: 500 }
    )
  }
}
