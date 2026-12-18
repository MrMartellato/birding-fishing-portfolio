import { getPhotos } from '@/lib/photos'
import Portfolio from '@/app/components/Portfolio'

// Read the photo index on every request so newly uploaded photos appear
// immediately without rebuilding the site.
export const dynamic = 'force-dynamic'

export default async function Home() {
  const photos = await getPhotos()
  return <Portfolio photos={photos} />
}
