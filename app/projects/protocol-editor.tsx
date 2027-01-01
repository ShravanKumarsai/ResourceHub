'use client'

import { useState } from 'react'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/ui/native-select'

export function ProtocolEditor({ templates }: { templates:string[] }) {
  const [draft,setDraft] = useState('')
  return <>
    {!!templates.length && <label>Reuse a protocol from this page
      <NativeSelect value="" onChange={e => {
        const text = templates[Number(e.target.value)]
        if (text) setDraft(current => current ? current + '\n' + text : text)
      }}>
        <option value="" disabled>Append steps from a protocol</option>
        {templates.map((text,i)=><option key={i} value={i}>{text.slice(0,65)}</option>)}
      </NativeSelect>
    </label>}
    <label>Procedure and safety notes
      <Textarea name="content" rows={6} required minLength={3} maxLength={4000} value={draft} onChange={e=>setDraft(e.target.value)} />
    </label>
    <p className="text-sm text-ink-muted">Project notes never replace the lab’s approved safety procedure.</p>
  </>
}
