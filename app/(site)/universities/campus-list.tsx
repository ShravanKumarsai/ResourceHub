'use client'

import { useEffect, useState } from 'react'
import { Bookmark, Building2, ChevronRight, SearchX, SlidersHorizontal } from 'lucide-react'
import { EmptyState } from '@/components/page-header'
import { RouteLink as Link } from '@/components/ui/route-link'
import { NativeSelect } from '@/components/ui/native-select'
import { Button } from '@/components/ui/button'

type Campus = {
  id:string; name:string; home:boolean; partner:boolean; visit:boolean; researcher:boolean; city:string|null
  subjects:string[]; departments:string[]; domain:string|null; available?:number; count:number; days:number|null; mark?:string|null
}

export function CampusList({campuses,term,audience,account}:{campuses:Campus[];term:string;audience:string;account:string}) {
  const storage = 'rh-campuses-' + account
  const [saved,setSaved] = useState<string[]>([])
  const [selected,setSelected] = useState<string[]>([])
  const [filter,setFilter] = useState('')
  const [showFilters,setShowFilters] = useState(false)
  const [city,setCity] = useState('')
  const [subject,setSubject] = useState('')
  const [limit,setLimit] = useState(12)
  const [temporary,setTemporary] = useState(false)
  useEffect(()=>{
    try {
      const data:unknown = JSON.parse(localStorage.getItem(storage) || '[]')
      if (Array.isArray(data)) setSaved(campuses.map(c=>c.id).filter(id=>data.includes(id)))
    } catch {setTemporary(true)}
  },[storage,campuses])
  function toggle(id:string) {
    const next = saved.includes(id) ? saved.filter(item=>item!==id) : [...saved,id]
    setSaved(next)
    try {localStorage.setItem(storage,JSON.stringify(next))} catch {setTemporary(true)}
  }
  const words = term.toLowerCase().split(/\s+/)
  const results = campuses.filter(c=>{
    const text = [c.name,c.city,c.domain,...c.departments,...c.subjects].join(' ').toLowerCase()
    return words.every(w=>text.includes(w)) && (!city || c.city===city) &&
      (!subject || [...c.departments,...c.subjects].includes(subject)) &&
      (!audience || (audience==='visit'?c.visit:c.researcher)) &&
      (!filter || (filter==='saved'?saved.includes(c.id):filter==='partner'?c.partner:!!c.available))
  })
  const compare = campuses.filter(c=>selected.includes(c.id))
  function access(c:Campus) {
    return [c.home && 'Your university',c.partner && 'Partner campus',c.visit && 'Visiting students',c.researcher && 'Research applications'].filter(Boolean).join(' · ') || 'Campus only'
  }
  function details(c:Campus) {
    return <><p className="font-medium">{c.count} {c.count===1?'resource':'resources'}{c.available!=null && ' · '+c.available+' listed as available'}</p>
      <p>{access(c)}</p><p className="text-ink-muted">{c.days ? 'Typical review · '+c.days+(c.days===1?' day':' days'):'Review time varies'}</p></>
  }
  const activeFilters = [filter,city,subject].filter(Boolean).length
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <h2 className="font-semibold" aria-live="polite">{results.length} {results.length===1?'university':'universities'}</h2>
      <Button className="sm:hidden" variant="outline" aria-expanded={showFilters} aria-controls="university-filters" onClick={()=>setShowFilters(open=>!open)}>
        <SlidersHorizontal aria-hidden/>Filters{activeFilters>0?' ('+activeFilters+')':saved.length>0?' & saved':''}
      </Button>
      {(term||audience||activeFilters>0) && <Link href="/universities" onClick={()=>{setFilter('');setSubject('');setCity('');setLimit(12)}} className="inline-flex min-h-11 items-center text-link underline">Clear filters</Link>}
    </div>
    <div id="university-filters" className={`gap-3 text-sm sm:grid sm:grid-cols-3 ${showFilters?'grid':'hidden'}`} onChange={()=>setLimit(12)}>
      <label>City<NativeSelect className="mt-1 h-11" value={city} onChange={e=>setCity(e.target.value)}><option value="">All cities</option>
        {[...new Set(campuses.flatMap(c=>c.city?[c.city]:[]))].sort().map(v=><option key={v}>{v}</option>)}</NativeSelect></label>
      <label>Department or subject<NativeSelect className="mt-1 h-11" value={subject} onChange={e=>setSubject(e.target.value)}><option value="">All subjects</option>
        {[...new Set(campuses.flatMap(c=>[...c.subjects,...c.departments]))].sort().map(v=><option key={v}>{v}</option>)}</NativeSelect></label>
      <label>Show<NativeSelect className="mt-1 h-11" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All matches</option>
        <option value="ready">Available equipment</option><option value="saved">Saved on this device ({saved.length})</option>
        {campuses.some(c=>c.home) && <option value="partner">Partner universities</option>}</NativeSelect></label>
    </div>
    {temporary && <p role="status">Storage is disabled. Saved universities will clear when you leave.</p>}
    {compare.length>0 && <section className="surface-panel space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Compare universities · {compare.length} of 3</h2>
        <Button variant="outline" onClick={()=>setSelected([])}>Clear comparison</Button></div>
      <div className="grid gap-4 text-sm sm:grid-cols-3">{compare.map(c=><div key={c.id} className="space-y-1 border-l-2 border-action pl-3 wrap-anywhere">
        <Link href={'/universities/'+c.id} className="font-semibold text-link underline">{c.name}</Link><p>{c.city}</p>{details(c)}
        <button className="min-h-11 text-link underline" onClick={()=>setSelected(selected.filter(id=>id!==c.id))}>Remove</button>
      </div>)}</div>
    </section>}
    {results.length ? <div className="grid gap-4 lg:grid-cols-2">{results.slice(0,limit).map(c=>
      <article key={c.id} className="surface-panel flex flex-col p-4 text-sm wrap-anywhere hover:border-action">
        <Link href={'/universities/'+c.id} className="group flex flex-1 flex-col gap-3">
          <div className="flex items-center gap-3"><div className="rounded-xl bg-navy p-3 font-bold text-emphasis">{c.mark || <Building2 aria-hidden/>}</div>
            <div><h3 className="text-lg font-semibold">{c.name}</h3><p>{c.city}</p>{c.domain && <p className="text-xs text-ink-muted">Verified domain · {c.domain}</p>}</div>
            <ChevronRight aria-hidden className="ml-auto shrink-0 text-link motion-safe:transition-transform motion-safe:group-hover:translate-x-1"/>
          </div>
          <p className="text-ink-muted">{[...c.departments,...c.subjects].slice(0,4).join(' · ')}</p>
          <div className="mt-auto space-y-1 pb-3">{details(c)}</div>
        </Link>
        <div className="flex flex-wrap justify-between gap-1 border-t border-line pt-1">
          <Button variant="ghost" aria-pressed={saved.includes(c.id)} onClick={()=>toggle(c.id)}><Bookmark aria-hidden className={saved.includes(c.id)?'fill-current':''}/>{saved.includes(c.id)?'Saved':'Save'}</Button>
          <label className="inline-flex min-h-11 items-center gap-2"><input type="checkbox" className="size-4 accent-navy" checked={selected.includes(c.id)}
            disabled={selected.length===3 && !selected.includes(c.id)} onChange={e=>setSelected(e.target.checked?[...selected,c.id]:selected.filter(id=>id!==c.id))}/>Compare<span className="sr-only">{c.name}</span></label>
        </div>
      </article>)}</div> : <EmptyState icon={SearchX} title="No universities found" description="Try a different name or clear your filters."/>}
    {results.length>limit && <Button variant="outline" onClick={()=>setLimit(limit+12)}>Show more universities</Button>}
    <p className="text-sm text-ink-muted">Availability reflects listing status. Open a resource to check free times, access and training requirements.</p>
  </>
}
