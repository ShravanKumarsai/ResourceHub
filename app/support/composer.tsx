'use client'

import { useState } from 'react'
import { WorkflowForm } from '@/components/app/workflow-form'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { sendTicket } from './actions'

type Target = {id: string; revision: number; state: string}

export function Composer({ staff, campuses, ticket }: {
  staff: boolean
  campuses: {id: string; name: string}[]
  ticket?: Target
}) {
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [campus, setCampus] = useState('')
  const closed = ticket?.state === 'closed'
  const op = !ticket ? 'create' : closed ? 'reopen' : 'reply'
  const reference = ticket && <>
    <input type="hidden" name="id" value={ticket.id}/>
    <input type="hidden" name="revision" value={ticket.revision}/>
  </>
  if (closed && staff) return <p className="text-sm">Only the requester can reopen a closed conversation.</p>
  return <div className="space-y-4">
    <WorkflowForm action={sendTicket.bind(null, op, staff)} label={!ticket ? 'Open ticket' : closed ? 'Reopen and send' : 'Send reply'}>
      {reference}
      {!ticket && <>
        <label>Who can read your request?
          <NativeSelect value={campus} name="campus" onChange={event => setCampus(event.target.value)}>
            <option value="">ResourceHub platform operators</option>
            {campuses.map(item => <option key={item.id} value={item.id}>{item.name} administrators</option>)}
          </NativeSelect>
        </label>
        <p className="text-ink-muted">Choose a campus for local bookings. Contact ResourceHub for account issues, feedback or help joining an institution.</p>
        <label>Subject<Input name="subject" value={subject} onChange={event => setSubject(event.target.value)} required minLength={4} maxLength={100}/></label>
      </>}
      <label>{ticket ? 'Your reply' : 'Message'}
        <Textarea name="body" value={body} rows={5} required maxLength={2000} onChange={event => setBody(event.target.value)}/>
      </label>
      <p className="text-xs text-ink-muted">Leave out passwords, one-time codes, ID documents and private research data. {body.length} / 2,000</p>
    </WorkflowForm>
    {ticket && !closed && <WorkflowForm action={sendTicket.bind(null, 'close', staff)} label="Close ticket">
      {reference}
      <label className="grid-cols-[auto_1fr]"><input type="checkbox" required/>The issue is resolved. Close without sending another reply.</label>
    </WorkflowForm>}
  </div>
}
