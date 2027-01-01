import type { Metadata } from 'next'
import { ResourceDetail } from '@/components/resource/resource-detail'
import { getListedResource } from '@/lib/resources/queries'

type Props = {
  params: Promise<{ id: string }>
  searchParams: Promise<{ from?: string | string[]; mode?: string; date?:string; start?:string; end?:string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  const resource = await getListedResource(id)
  return resource
    ? { title: resource.name, description: resource.description.slice(0, 155) }
    : { title: 'Resource not found' }
}

export default async function ResourcePage({ params, searchParams }: Props) {
  const [{ id }, { from, mode, date, start, end }] = await Promise.all([params, searchParams])
  return <ResourceDetail id={id} from={from} mode={mode==="hi" || mode==="ta" || mode==="lite" ? mode : undefined} lowData={mode==="booking"} draft={{date,start,end}} />
}
