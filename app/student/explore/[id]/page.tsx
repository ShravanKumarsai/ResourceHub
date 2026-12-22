import { ResourceDetail } from '@/components/resource/resource-detail'

export default async function StudentResourcePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ from?: string | string[] }>
}) {
  const [{ id }, { from }] = await Promise.all([params, searchParams])
  return <ResourceDetail id={id} from={from} embedded />
}
