'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { returnPath } from '@/lib/auth/return-path'

// A token normally refreshes on its own. Only announce a problem after expiry.
export function ConnectionStatus() {
  const [offline,setOffline] = useState(false)
  const [expired,setExpired] = useState(false)
  const path = usePathname()
  useEffect(()=>{
    let timer:ReturnType<typeof setTimeout>
    const connectivity = ()=>setOffline(!navigator.onLine)
    connectivity()
    window.addEventListener('offline',connectivity)
    window.addEventListener('online',connectivity)
    const {data} = createClient().auth.onAuthStateChange((event,session)=>{
      clearTimeout(timer)
      if (session?.expires_at) {
        setExpired(false)
        timer = setTimeout(()=>setExpired(true),Math.max(0,session.expires_at*1000+15000-Date.now()))
      } else if (event==='SIGNED_OUT') setExpired(true)
    })
    return ()=>{
      clearTimeout(timer)
      data.subscription.unsubscribe()
      window.removeEventListener('offline',connectivity)
      window.removeEventListener('online',connectivity)
    }
  },[])
  if (!offline && !expired) return null
  return <div role="status" className="mb-4 rounded-xl bg-status-pending-bg p-4 text-sm text-status-pending">
    {offline ? 'You’re offline. Keep this page open and check your changes after reconnecting.' :
      <>Your session needs attention. Keep this tab open to preserve unsaved work. <a className="font-semibold underline" target="_blank" rel="noopener noreferrer" href={'/login?next='+encodeURIComponent(returnPath(path+location.search)??'/security')}>Sign in in a new tab</a></>}
  </div>
}
