import type { Application } from '@/app/institution/access/model'
import { institutionDateTime } from './ist'

export function CaseHistory({ application }: { application: Application }) {
  if (!application.history?.length) return null
  return <details>
    <summary className="cursor-pointer py-2 font-medium">Decisions and changes</summary>
    <ol className="space-y-3 border-l-2 border-line pl-3 text-sm wrap-anywhere">
      {application.history.map((event, index) => <li key={index}>
        <p className="font-medium capitalize">{event.previous === 'rejected' ? 'Appeal submitted' :
          event.previous_details ? 'Amended application' : event.stage === 'correction' ? 'Changes requested' : event.stage}</p>
        <p className="text-xs leading-5 text-ink-muted">{institutionDateTime(event.changed_at)}</p>
        {event.document_changed && <p>Supporting document added or replaced</p>}
        {event.note && <p>{event.note}</p>}
        {event.previous_details && <details className="mt-1 rounded-lg bg-canvas p-2">
          <summary className="cursor-pointer">Previous version</summary>
          <dl className="space-y-2 py-2">
            {Object.entries(event.previous_details).map(([name, value]) => typeof value === 'string' && name !== 'project_id' &&
              <div key={name}><dt className="capitalize text-ink-muted">{name.replaceAll('_', ' ')}</dt><dd>{value}</dd></div>)}
          </dl>
        </details>}
      </li>)}
      <li>Submitted · {institutionDateTime(application.created_at)}</li>
    </ol>
  </details>
}
