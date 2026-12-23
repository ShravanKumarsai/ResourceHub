import { CompactCatalogue, type CompactProps } from '@/components/site/compact-catalogue'

export const metadata = {
  title: 'प्रयोगशाला के उपकरण खोजें',
  description: 'संस्थान, शुल्क और उपलब्धता देखें। बुकिंग और सुरक्षा से जुड़ी जानकारी हिंदी में पढ़ें।',
}

export default function HindiCatalogue(props: CompactProps) {
  return <CompactCatalogue {...props} lang="hi" />
}
