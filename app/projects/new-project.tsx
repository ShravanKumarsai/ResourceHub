'use client'

import { useState } from 'react'
import { FolderPlus } from 'lucide-react'
import { Sheet, SheetTrigger, SheetContent, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import { WorkflowForm } from '@/components/app/workflow-form'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/ui/native-select'
import { buttonVariants } from '@/components/ui/button'
import { saveProject } from './actions'

const templates = {
  Experiment: 'Research question\n\nEquipment and samples\n\nMethod and safety precautions\n\nExpected results\n',
  Dissertation: 'Study objective\n\nSupervisor and methods\n\nEquipment and time needed\n\nMilestones\n',
  Collaboration: 'Participating institutions\n\nShared objective\n\nRoles and equipment\n\nData sharing and schedule\n',
}

export function NewProject() {
  const [proposal,setProposal] = useState('')
  const [fields,setFields] = useState({name:'',budget:'',funding:'',phase:'active'})
  return <Sheet>
    <SheetTrigger className={buttonVariants()}><FolderPlus aria-hidden/>New project</SheetTrigger>
    <SheetContent className="overflow-y-auto p-5 data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
      <SheetTitle>New project</SheetTitle>
      <SheetDescription>Start with an outline or your own text. Apply separately for equipment.</SheetDescription>
      <WorkflowForm action={saveProject.bind(null,'create','')} label="Create project">
        <label>Title<Input name="name" minLength={3} maxLength={160} required value={fields.name} onChange={e=>setFields({...fields,name:e.target.value})}/></label>
        <div className="flex flex-wrap gap-2" aria-label="Project outlines">{Object.entries(templates).map(([label,text])=>
          <button type="button" key={label} className="min-h-11 rounded-lg border border-line px-3 font-medium hover:border-action" onClick={()=>setProposal(old=>old ? old+'\n'+text : text)} disabled={proposal.includes(text.trim())} aria-label={label+' outline'}>{label}</button>)}</div>
        <label>Proposal<Textarea name="proposal" placeholder="Aim and equipment needed (20+ characters)" minLength={20} maxLength={4000} rows={6} required value={proposal} onChange={e=>setProposal(e.target.value)}/></label>
        <label>Funding source (optional)<Input name="funding" maxLength={240} value={fields.funding} onChange={e=>setFields({...fields,funding:e.target.value})}/></label>
        <label>Planning budget (₹)<Input type="number" name="budget" placeholder="0.00" min={0} step="0.01" required value={fields.budget} onChange={e=>setFields({...fields,budget:e.target.value})}/></label>
        <label>Project status<NativeSelect name="phase" value={fields.phase} onChange={e=>setFields({...fields,phase:e.target.value})}><option value="draft">Draft</option><option value="active">Active</option></NativeSelect></label>
      </WorkflowForm>
    </SheetContent>
  </Sheet>
}
