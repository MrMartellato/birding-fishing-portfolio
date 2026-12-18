import exifr from 'exifr'
import type { CameraMetadata } from './types'

type ExifBag = Record<string, unknown>

function pick(bag: ExifBag, keys: string[]): unknown {
  for (const key of keys) {
    const value = bag[key]
    if (value !== undefined && value !== null && value !== '') return value
  }
  return undefined
}

function toNumber(value: unknown): number | undefined {
  if (value === undefined || value === null) return undefined
  const n = typeof value === 'number' ? value : parseFloat(String(value))
  return Number.isFinite(n) ? n : undefined
}

function formatShutter(exposureTime: number): string {
  return exposureTime < 1
    ? `1/${Math.round(1 / exposureTime)}s`
    : `${exposureTime.toFixed(2)}s`
}

/**
 * Pull the camera settings we display from an uploaded image buffer.
 * GPS and personal metadata are deliberately ignored (gps: false).
 */
export async function extractCameraMetadata(buffer: Buffer): Promise<CameraMetadata | undefined> {
  let exifData: ExifBag | undefined

  try {
    exifData = (await exifr.parse(buffer, {
      ifd0: {},
      exif: true,
      gps: false,
      translateKeys: true,
      translateValues: false,
      reviveValues: true,
      sanitize: true,
      mergeOutput: true,
    })) as ExifBag | undefined

    if (!exifData || Object.keys(exifData).length === 0) {
      exifData = (await exifr.parse(buffer, {
        ifd0: {},
        exif: true,
        gps: false,
        translateKeys: false,
        translateValues: false,
        reviveValues: true,
        sanitize: true,
        mergeOutput: true,
      })) as ExifBag | undefined
    }
  } catch (error) {
    console.error('EXIF extraction failed:', error)
    return undefined
  }

  if (!exifData) return undefined

  const camera: CameraMetadata = {}

  const make = pick(exifData, ['Make', 'make', 'Manufacturer'])
  if (typeof make === 'string' && make.trim()) camera.make = make.trim()

  const model = pick(exifData, ['Model', 'model', 'Camera Model Name'])
  if (typeof model === 'string' && model.trim()) camera.model = model.trim()

  const iso = toNumber(pick(exifData, ['ISO', 'ISOSpeedRatings', 'iso', 'ISOSpeed', 'ISO Speed Ratings']))
  if (iso !== undefined) camera.iso = iso

  const lens = pick(exifData, ['LensModel', 'Lens', 'LensMake', 'LensModel2', 'Lens Model', 'Lens Info'])
  if (typeof lens === 'string' && lens.trim()) camera.lens = lens.trim()

  // Aperture
  const fNumber = toNumber(pick(exifData, ['FNumber', 'fNumber', 'F-Number', 'FNumber']))
  if (fNumber !== undefined) {
    camera.aperture = `f/${fNumber.toFixed(1)}`
  } else {
    const apertureValue = toNumber(pick(exifData, ['ApertureValue', 'apertureValue', 'Aperture Value']))
    if (apertureValue !== undefined) {
      camera.aperture = `f/${Math.pow(2, apertureValue / 2).toFixed(1)}`
    }
  }

  // Shutter speed
  const exposureTime = toNumber(pick(exifData, ['ExposureTime', 'exposureTime', 'Exposure Time']))
  if (exposureTime !== undefined && exposureTime > 0) {
    camera.shutterSpeed = formatShutter(exposureTime)
  } else {
    const shutterSpeedValue = toNumber(pick(exifData, ['ShutterSpeedValue', 'shutterSpeedValue', 'Shutter Speed Value']))
    if (shutterSpeedValue !== undefined) {
      const seconds = Math.pow(2, -shutterSpeedValue)
      if (seconds > 0) camera.shutterSpeed = formatShutter(seconds)
    }
  }

  // Focal length
  const focalLength = toNumber(pick(exifData, ['FocalLength', 'focalLength', 'Focal Length']))
  if (focalLength !== undefined) {
    camera.focalLength = `${Math.round(focalLength)}mm`
  } else {
    const focal35 = toNumber(pick(exifData, ['FocalLengthIn35mmFormat', 'focalLengthIn35mmFormat', 'Focal Length In 35mm Format']))
    if (focal35 !== undefined) camera.focalLength = `${Math.round(focal35)}mm (35mm eq)`
  }

  return Object.keys(camera).length > 0 ? camera : undefined
}
