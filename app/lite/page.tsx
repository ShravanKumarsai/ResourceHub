import { CompactCatalogue, type CompactProps } from '@/components/site/compact-catalogue'

export const metadata = {
  title: 'Low-data catalogue',
  description: 'Browse equipment and booking guidance in a text-only directory.',
}

export default function LowDataCatalogue(props: CompactProps) {
  return <CompactCatalogue {...props} lang="en" />
}
