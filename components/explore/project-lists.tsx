'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { FolderOpen, Plus } from 'lucide-react'
import { MAX_NAME, MAX_PROJECTS, projectName, readProjects, type ProjectList } from '@/lib/resources/project-lists'
import { shortlistHref, shortlistIds } from '@/lib/resources/resource-id'
import { ConfirmAction } from '@/components/app/confirm-action'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const KEY = 'resourcehub:public-projects:v1'

export function ProjectLists({ ids }: { ids: string[] }) {
  const [projects, setProjects] = useState<ProjectList[]>([])
  const [name, setName] = useState('')
  const [status, setStatus] = useState('')
  const [enabled, setEnabled] = useState(false)

  useEffect(() => {
    function load() {
      try {
        setProjects(readProjects(window.localStorage.getItem(KEY), shortlistIds))
        setEnabled(true)
      } catch {
        setStatus('Storage is unavailable. You can still copy a comparison link.')
        setEnabled(false)
      }
    }
    function sync(event: StorageEvent) {
      if (event.key === null || event.key === KEY) load()
    }
    load()
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  function save(next: ProjectList[], message: string) {
    try {
      if (next.length) window.localStorage.setItem(KEY, JSON.stringify(next))
      else window.localStorage.removeItem(KEY)
      setProjects(next)
      setStatus(message)
      setName('')
    } catch {
      setStatus('Could not save changes. Check storage permissions or copy a comparison link.')
    }
  }

  const selection = shortlistIds(ids)
  const count = selection.length + (selection.length === 1 ? ' listing' : ' listings')

  return (
    <section aria-labelledby="device-projects" className="surface-panel min-w-0 space-y-3 p-4 text-sm sm:p-5">
      <h2 id="device-projects" className="flex items-center gap-2 text-base font-semibold">
        <FolderOpen aria-hidden className="text-teal size-5" /> Projects on this device
      </h2>
      <p id="project-privacy" className="text-ink-muted max-w-3xl leading-6">
        Anyone using this browser can see saved project names and equipment IDs, even after sign-out.
        Avoid confidential names. Shared links include only public listing IDs.
      </p>
      {selection.length > 0 && (
        <form className="flex flex-wrap items-end gap-3" onSubmit={event => {
          event.preventDefault()
          const label = projectName(name)
          if (!label) return setStatus('Enter a project name using up to 60 characters.')
          if (projects.some(p => p.name.toLowerCase() === label.toLowerCase())) {
            return setStatus('That name already exists. Use Replace below or choose a different name.')
          }
          if (projects.length >= MAX_PROJECTS) return setStatus('Remove a project before adding another one.')
          save([{ name: label, ids: selection }, ...projects], 'Saved ' + count + ' to ' + label + '.')
        }}>
          <label className="grid min-w-0 flex-1 basis-52 gap-1 font-medium">
            New project name
            <Input value={name} autoComplete="off" required maxLength={MAX_NAME} aria-describedby="project-privacy"
              onChange={e => setName(e.currentTarget.value)} placeholder="e.g. Materials testing" />
          </label>
          <Button type="submit" disabled={!enabled}><Plus aria-hidden /> Save {count}</Button>
        </form>
      )}
      {enabled && !projects.length && !selection.length && <p>No saved projects in this browser.</p>}
      {projects.length > 0 && (
        <>
          <ul className="divide-line-muted divide-y">
            {projects.map(project => {
              const current = selection.join() === project.ids.join()
              return (
                <li key={project.name} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <Link href={shortlistHref(project.ids)} prefetch={false} aria-current={current ? 'page' : undefined}
                    className="text-teal inline-flex min-h-11 min-w-0 items-center gap-2 font-medium underline underline-offset-4">
                    <span className="wrap-anywhere">{project.name}</span>
                    <span className="shrink-0">({project.ids.length})</span>
                  </Link>
                  <div className="flex flex-wrap items-center gap-2">
                    {current ? <span className="text-ink-muted text-xs">Viewing</span> : selection.length > 0 && (
                      <ConfirmAction title={'Replace ' + project.name + '?'} action="replace"
                        description={'Save the current ' + count + ' in place of the previous selection.'}
                        onConfirm={() => save(projects.map(p => p === project ? { ...p, ids: selection } : p), 'Updated ' + project.name + '.')}>
                        Replace
                      </ConfirmAction>
                    )}
                    <ConfirmAction title={'Remove ' + project.name + '?'} action="remove"
                      description="Remove this saved project from the browser. Existing links still work."
                      onConfirm={() => save(projects.filter(p => p !== project), 'Removed ' + project.name + '.')}>
                      Remove
                    </ConfirmAction>
                  </div>
                </li>
              )
            })}
          </ul>
          <ConfirmAction title="Clear all projects?" action="clear" description="Erase all saved project names and shortlists from this browser. Existing links still work."
            onConfirm={() => save([], 'All saved projects cleared from this browser.')}>
            Clear all projects
          </ConfirmAction>
        </>
      )}
      <p role="status" className="text-teal wrap-anywhere font-medium empty:hidden">{status}</p>
    </section>
  )
}
