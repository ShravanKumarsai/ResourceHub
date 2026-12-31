'use client'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import WorkspaceSearch from './workspace-search'
export default function Launcher({ close }: { close: () => void }) {
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value) close()
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogTitle>Find in ResourceHub</DialogTitle>
        <WorkspaceSearch role="student" close={close} publicMode />
      </DialogContent>
    </Dialog>
  )
}
