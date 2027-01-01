import { workspaceInfo } from '@/components/app/workspace-frame'
import { PageHeader } from '@/components/page-header'
import { Practice } from './practice'

export const metadata = { title: 'Try a guided demo' }

export default async function Demo() {
  const workspace = await workspaceInfo()
  return <div className="container-page max-w-4xl space-y-6 py-8 sm:py-12">
    <PageHeader title="A day in the microscopy lab" description="Choose a role and practise three decisions. This example runs in your browser. No account, booking or campus record will be created."/>
    <Practice home={workspace?.home}/>
  </div>
}
