import { CollectionDesk } from '@/components/app/collection-desk'
import type { Metadata } from 'next'
import { ManagerHandoverHistory } from '@/components/app/manager-handover-history'

export const metadata: Metadata = { title: 'Handover history' }

export default async function Page({ searchParams }: { searchParams: Promise<{ asset?: string }> }) {
  const { asset } = await searchParams
  return <><CollectionDesk key={asset} asset={asset} /><ManagerHandoverHistory /></>
}
