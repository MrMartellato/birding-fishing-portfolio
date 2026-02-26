import { NextRequest, NextResponse } from 'next/server'
import { writeFile } from 'fs/promises'
import { existsSync, mkdirSync } from 'fs'
import path from 'path'
import { verifyToken } from '@/lib/auth'
import { addPhoto, type Photo } from '@/lib/data'
import exifr from 'exifr'

export async function POST(request: NextRequest) {
  try {
    // Verify authentication
    const authHeader = request.headers.get('authorization')
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const token = authHeader.substring(7)
    if (!verifyToken(token)) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    // Parse form data
    const formData = await request.formData()
    const category = formData.get('category') as string
    const species = formData.get('species') as string
    const scientificName = formData.get('scientificName') as string
    const dateCaptured = formData.get('dateCaptured') as string
    const photo = formData.get('photo') as File

    if (!category || !species || !scientificName || !dateCaptured || !photo) {
      return NextResponse.json(
        { error: 'All fields are required' },
        { status: 400 }
      )
    }

    if (category !== 'birding' && category !== 'fishing' && category !== 'planespotting') {
      return NextResponse.json(
        { error: 'Invalid category' },
        { status: 400 }
      )
    }

    // Save file
    const uploadsDir = path.join(process.cwd(), 'public', 'uploads')
    if (!existsSync(uploadsDir)) {
      mkdirSync(uploadsDir, { recursive: true })
    }

    const bytes = await photo.arrayBuffer()
    const buffer = Buffer.from(bytes)

    const fileExtension = photo.name.split('.').pop()
    const filename = `${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExtension}`
    const filepath = path.join(uploadsDir, filename)

    await writeFile(filepath, buffer)

    // Extract EXIF metadata
    let cameraMetadata: Photo['camera'] | undefined
    try {
      // Try parsing with both translated and non-translated keys
      let exifData = await exifr.parse(buffer, {
        ifd0: true,
        exif: true,
        gps: false,
        translateKeys: true,
        translateValues: false,
        reviveValues: true,
        sanitize: true,
        mergeOutput: true,
      })
      
      // If no data with translated keys, try without translation
      if (!exifData || Object.keys(exifData).length === 0) {
        exifData = await exifr.parse(buffer, {
          ifd0: true,
          exif: true,
          gps: false,
          translateKeys: false,
          translateValues: false,
          reviveValues: true,
          sanitize: true,
          mergeOutput: true,
        })
      }

      console.log('EXIF data extracted:', JSON.stringify(exifData, null, 2))

      if (exifData) {
        // Format aperture - try multiple key variations
        let aperture: string | undefined
        const fNumberValue = exifData.FNumber || exifData.fNumber || exifData['F-Number'] || exifData['FNumber']
        const apertureValue = exifData.ApertureValue || exifData.apertureValue || exifData['Aperture Value']
        
        if (fNumberValue) {
          const fNumber = typeof fNumberValue === 'number' ? fNumberValue : parseFloat(String(fNumberValue))
          if (!isNaN(fNumber)) {
            aperture = `f/${fNumber.toFixed(1)}`
          }
        } else if (apertureValue) {
          const av = typeof apertureValue === 'number' ? apertureValue : parseFloat(String(apertureValue))
          if (!isNaN(av)) {
            // Convert ApertureValue to f-number (approximate)
            const fNumber = Math.pow(2, av / 2).toFixed(1)
            aperture = `f/${fNumber}`
          }
        }

        // Format shutter speed - try multiple key variations
        let shutterSpeed: string | undefined
        const exposureTimeValue = exifData.ExposureTime || exifData.exposureTime || exifData['Exposure Time']
        const shutterSpeedValue = exifData.ShutterSpeedValue || exifData.shutterSpeedValue || exifData['Shutter Speed Value']
        
        if (exposureTimeValue) {
          const exposureTime = typeof exposureTimeValue === 'number' ? exposureTimeValue : parseFloat(String(exposureTimeValue))
          if (!isNaN(exposureTime)) {
            if (exposureTime < 1) {
              shutterSpeed = `1/${Math.round(1 / exposureTime)}s`
            } else {
              shutterSpeed = `${exposureTime.toFixed(2)}s`
            }
          }
        } else if (shutterSpeedValue) {
          const sv = typeof shutterSpeedValue === 'number' ? shutterSpeedValue : parseFloat(String(shutterSpeedValue))
          if (!isNaN(sv)) {
            const exposureTime = Math.pow(2, -sv)
            if (exposureTime < 1) {
              shutterSpeed = `1/${Math.round(1 / exposureTime)}s`
            } else {
              shutterSpeed = `${exposureTime.toFixed(2)}s`
            }
          }
        }

        // Format focal length - try multiple key variations
        let focalLength: string | undefined
        const focalLengthValue = exifData.FocalLength || exifData.focalLength || exifData['Focal Length']
        const focalLength35Value = exifData.FocalLengthIn35mmFormat || exifData.focalLengthIn35mmFormat || exifData['Focal Length In 35mm Format']
        
        if (focalLengthValue) {
          const fl = typeof focalLengthValue === 'number' ? focalLengthValue : parseFloat(String(focalLengthValue))
          if (!isNaN(fl)) {
            focalLength = `${Math.round(fl)}mm`
          }
        } else if (focalLength35Value) {
          const fl35 = typeof focalLength35Value === 'number' ? focalLength35Value : parseFloat(String(focalLength35Value))
          if (!isNaN(fl35)) {
            focalLength = `${Math.round(fl35)}mm (35mm eq)`
          }
        }

        // Try multiple key variations (translated and non-translated)
        cameraMetadata = {
          make: exifData.Make || exifData.make || exifData.Manufacturer,
          model: exifData.Model || exifData.model || exifData['Camera Model Name'],
          iso: exifData.ISO || exifData.ISOSpeedRatings || exifData.iso || exifData.ISOSpeed || exifData['ISO Speed Ratings'],
          aperture,
          shutterSpeed,
          focalLength,
          lens: exifData.LensModel || exifData.Lens || exifData.LensMake || exifData.LensModel2 || exifData['Lens Model'] || exifData['Lens Info'],
        }
        
        // Clean up undefined values
        Object.keys(cameraMetadata).forEach(key => {
          if (cameraMetadata[key as keyof typeof cameraMetadata] === undefined) {
            delete cameraMetadata[key as keyof typeof cameraMetadata]
          }
        })
        
        // Only include if there's at least one property
        if (Object.keys(cameraMetadata).length === 0) {
          cameraMetadata = undefined
        } else {
          console.log('Camera metadata extracted:', JSON.stringify(cameraMetadata, null, 2))
        }
      } else {
        console.log('No EXIF data found in image')
      }
    } catch (exifError) {
      console.error('EXIF extraction failed:', exifError)
      // Continue without metadata if extraction fails
    }

    // Save photo metadata
    console.log('Saving photo with camera metadata:', cameraMetadata)
    const newPhoto = addPhoto({
      category: category as 'birding' | 'fishing' | 'planespotting',
      species,
      scientificName,
      dateCaptured,
      filename,
      camera: cameraMetadata,
    })
    
    console.log('Photo saved:', JSON.stringify(newPhoto, null, 2))

    return NextResponse.json({ photo: newPhoto }, { status: 201 })
  } catch (error) {
    console.error('Upload error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

