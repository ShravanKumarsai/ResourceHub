'use client'

import { useRef, useState } from 'react'
import { ArrowRight, Building2, CheckCircle2, GraduationCap, Microscope } from 'lucide-react'
import { RouteLink as Link } from '@/components/ui/route-link'
import { Button, buttonVariants } from '@/components/ui/button'

type Step = [string, string, string, string, number, string]
const roles = [
  {
    name:'Student', icon:GraduationCap, destination:'/universities', next:'Find a university',
    steps:[
      ['Join the university','Your university is listed. You have a campus email but no active membership.',
        'Submit enrolment proof for review','Use the email address as permission',0,
        'Your university must verify your membership. Visiting researchers can instead apply to a host with their proposal.'],
      ['Choose a slot','You have training clearance. The microscope costs ₹200 per hour. It is booked from 10:00 to 11:00 IST with a 30-minute cleanup period.',
        'Start at 11:00 IST','Start at 11:30 IST',1,
        'Cleanup is part of the protected time. A two-hour session starting at 11:30 costs ₹400 at the listed rate.'],
      ['A repair interrupts your booking','The lab pauses bookings for maintenance. You can work on Tuesday or Thursday.',
        'Rank both preferred times','Arrive at the original time',0,
        'The system can try your preferred slots in order after repairs. Check your booking for confirmation before travelling.'],
    ] as Step[],
  },
  {
    name:'Lab manager', icon:Microscope, destination:'/login', next:'Sign in to your lab',
    steps:[
      ['Review a request','An applicant is enrolled but the instrument requires verified training.',
        'Accept enrolment as training','Check the training record first',1,
        'Access and training are separate checks. Confirm the required clearance before approving use.'],
      ['Verify collection','The approved borrower arrives to collect the microscope.',
        'Check identity and record its condition','Wait until the return to inspect it',0,
        'Verify the checkout and record the original condition so you can compare it at return.'],
      ['Inspect the return','A lens is cracked. Tomorrow’s session is already confirmed.',
        'Leave the instrument available','Record damage and pause for maintenance',1,
        'Confirm the return condition, keep the instrument blocked and check affected bookings before restoring service.'],
    ] as Step[],
  },
  {
    name:'Administrator', icon:Building2, destination:'/institution/login', next:'Open administrator login',
    steps:[
      ['Prepare the campus','An administrator is joining your team.',
        'Use one shared administrator login','Use individual accounts and two-step verification',1,
        'Separate accounts keep the audit trail useful. Check your recovery plan before enforcing two-step verification.'],
      ['Review enrolment','A student has submitted an ID but the department differs from the roster.',
        'Ask for a correction','Approve on the strength of the email domain',0,
        'Request the missing evidence before granting access. Confirm the department and enrolment end date.'],
      ['Check pilot readiness','A partner wants to send students next week.',
        'Review the agreement and visitor approvals','Allow every visitor immediately',0,
        'Confirm the partnership, host access rules, training and home campus endorsements. Review unresolved cases in campus readiness.'],
    ] as Step[],
  },
]

export function Practice({ home }: { home?: string }) {
  const [index,setIndex] = useState(0)
  const [step,setStep] = useState(0)
  const [choice,setChoice] = useState<number|null>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const role = roles[index]
  const current = role.steps[step]
  const correct = current && choice === current[4]
  function advance(n:number) {
    setChoice(null)
    setStep(n)
    title.current?.focus()
  }
  return <section className="space-y-5" aria-label="Practice session">
    <div role="group" aria-label="Choose a role" className="flex flex-wrap gap-2">
      {roles.map(({name,icon:Icon},i) =>
        <Button key={name} aria-pressed={index===i} variant={index===i?'default':'outline'}
          onClick={() => { if(i!==index){ setIndex(i); advance(0) } }}>
          <Icon aria-hidden/>{name}
        </Button>)}
    </div>
    <div className="overflow-hidden rounded-2xl border border-line bg-card">
      <div className="space-y-4 bg-navy p-5 sm:p-7">
        <div className="flex items-center justify-between text-sm text-white/85">
          <span>{role.name} · Practice</span><span>{step} of {role.steps.length} complete</span>
        </div>
        <div aria-hidden className="h-1 overflow-hidden rounded bg-white/20">
          <div className="h-full bg-action motion-safe:transition-[width] motion-safe:duration-200" style={{width:step/role.steps.length*100+'%'}}/>
        </div>
        <h2 ref={title} tabIndex={-1} className="text-2xl font-semibold text-white outline-none">{current?.[0] ?? 'Practice complete'}</h2>
        <p className="leading-7 text-white/85">{current?.[1] ?? 'Switch roles to see the same lab from another perspective, or continue to ResourceHub.'}</p>
      </div>
      <div className="space-y-4 p-5 sm:p-7">
        {current ? <>
          <div role="group" aria-label="Choose an action" className="grid gap-3 sm:grid-cols-2">
            {current.slice(2,4).map((answer,i) => <button key={answer} type="button" aria-pressed={choice===i}
              onClick={() => setChoice(i)}
              className="flex min-h-16 items-center gap-3 rounded-xl border border-line p-4 text-left font-medium hover:border-action focus-visible:outline-link aria-pressed:border-action aria-pressed:bg-teal-soft motion-safe:transition-colors">
              <span className="text-link">{i===0?'A':'B'}</span>{answer}
            </button>)}
          </div>
          <div role="status" className="text-sm leading-6">
            {choice !== null && <p><strong>{correct ? 'Correct. ' : 'Try again. '}</strong>{current[5]}</p>}
          </div>
          {correct && <Button onClick={() => advance(step+1)}>
            {step+1===role.steps.length?'Finish practice':'Next decision'}<ArrowRight aria-hidden/>
          </Button>}
        </> : <div className="flex flex-wrap gap-3">
          <Link href={home ?? role.destination} className={buttonVariants()}><CheckCircle2 aria-hidden/>{home ? 'Return to workspace' : role.next}</Link>
          <Button variant="outline" onClick={() => advance(0)}>Practise again</Button>
        </div>}
      </div>
    </div>
  </section>
}
