import type { Photo } from '@/lib/types'

type PhotoImageProps = {
  photo: Pick<Photo, 'src' | 'sources' | 'width' | 'height'>
  alt: string
  /** Responsive `sizes` hint for the browser's srcset picker */
  sizes?: string
  className?: string
  loading?: 'eager' | 'lazy'
  draggable?: boolean
}

/**
 * Responsive picture element backed by the WebP + AVIF derivatives in R2.
 * The surrounding <picture> uses display: contents so the <img> keeps the
 * layout classes passed in (works with the existing drift/index/modal CSS).
 */
export default function PhotoImage({
  photo,
  alt,
  sizes = '100vw',
  className,
  loading = 'lazy',
  draggable = false,
}: PhotoImageProps) {
  const avif = photo.sources.map((source) => `${source.avif} ${source.width}w`).join(', ')
  const webp = photo.sources.map((source) => `${source.webp} ${source.width}w`).join(', ')

  return (
    <picture className="contents">
      {avif && <source type="image/avif" srcSet={avif} sizes={sizes} />}
      {webp && <source type="image/webp" srcSet={webp} sizes={sizes} />}
      <img
        src={photo.src}
        alt={alt}
        width={photo.width}
        height={photo.height}
        loading={loading}
        decoding="async"
        draggable={draggable}
        className={className}
      />
    </picture>
  )
}
