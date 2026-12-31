import { CompactCatalogue, type CompactProps } from '@/components/site/compact-catalogue'

export const metadata = {
  title: 'ஆய்வகக் கருவிகளைத் தேடுங்கள்',
  description: 'கருவிகளின் கட்டணம், பயிற்சி விதிகள் மற்றும் முன்பதிவு வழிமுறைகளைத் தமிழில் படிக்கவும்.',
}

export default function TamilCatalogue(props: CompactProps) {
  return <CompactCatalogue {...props} lang="ta" />
}
