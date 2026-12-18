import type { Metadata } from 'next'
import FamilyGallery from '@/app/components/FamilyGallery'

export const metadata: Metadata = {
  title: "Family Photos — Eric's Life Lists",
  robots: { index: false, follow: false },
}

export default function FamilyPage() {
  return <FamilyGallery />
}
