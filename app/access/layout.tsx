import { WorkspaceFrame } from '@/components/app/workspace-frame'

export default function AccessLayout({ children }: { children: React.ReactNode }) {
  // The page owns the sign-in redirect so that the application intent survives login.
  return <WorkspaceFrame guest={<main id="main">{children}</main>}>{children}</WorkspaceFrame>
}
