import { NextRequest, NextResponse } from 'next/server'
import { readFile } from 'fs/promises'
import path from 'path'
import { verifyToken } from '@/lib/auth'
import { getPhotos, updatePhoto, type Photo } from '@/lib/data'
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

    const photos = getPhotos()
    const results = {
      total: photos.length,
      updated: 0,
      skipped: 0,
      errors: [] as string[],
    }

    for (const photo of photos) {
      try {

        // Read the image file
        const filepath = path.join(process.cwd(), 'public', 'uploads', photo.filename)
        
        try {
          const buffer = await readFile(filepath)
          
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
              }
            }
          } catch (exifError) {
            console.error(`EXIF extraction failed for ${photo.filename}:`, exifError)
            // Continue without metadata if extraction fails
          }

          // Update photo with camera metadata
          if (cameraMetadata) {
            updatePhoto(photo.id, { camera: cameraMetadata })
            results.updated++
            console.log(`Updated EXIF data for ${photo.filename}`)
          } else {
            results.skipped++
            console.log(`No EXIF data found for ${photo.filename}`)
          }
        } catch (fileError) {
          results.errors.push(`Failed to read ${photo.filename}: ${fileError}`)
          console.error(`Failed to read file ${photo.filename}:`, fileError)
        }
      } catch (error) {
        results.errors.push(`Error processing ${photo.filename}: ${error}`)
        console.error(`Error processing photo ${photo.id}:`, error)
      }
    }

    return NextResponse.json({
      message: 'EXIF data update completed',
      results,
    })
  } catch (error) {
    console.error('Error updating EXIF data:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

