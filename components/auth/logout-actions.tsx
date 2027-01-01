'use client'

import { saveIntent } from '@/lib/auth/intent'
import { useState } from 'react'
import { LogOut } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { createClient } from '@/lib/supabase/client'

function useLogout() {
  const [isSigningOut, setIsSigningOut] = useState(false)

  async function signOut() {
    if (isSigningOut) return
    setIsSigningOut(true)

    try {
      const { error } = await createClient().auth.signOut({ scope: 'local' })
      if (error) {
        toast.error('Could not sign out. Please try again.')
        return
      }

      document.cookie = 'rh_navigation=; Path=/; Max-Age=0; SameSite=Lax'
      saveIntent()
      window.location.replace('/login')
    } catch {
      toast.error('Could not sign out. Please try again.')
    } finally {
      setIsSigningOut(false)
    }
  }

  return { isSigningOut, signOut }
}

export function LogoutButton() {
  const { isSigningOut, signOut } = useLogout()

  return (
    <Button type="button" variant="outline" onClick={signOut} disabled={isSigningOut}>
      <LogOut aria-hidden="true" />
      {isSigningOut ? 'Signing out…' : 'Sign out'}
    </Button>
  )
}

export function LogoutMenuItem() {
  const { isSigningOut, signOut } = useLogout()

  return (
    <DropdownMenuItem onClick={signOut} disabled={isSigningOut}>
      <LogOut aria-hidden="true" />
      {isSigningOut ? 'Signing out…' : 'Log out'}
    </DropdownMenuItem>
  )
}

export function RemoteLogoutButton() {
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState('')
  async function signOutOthers() {
    if (pending) return
    setPending(true)
    setResult('')
    try {
      const { error } = await createClient().auth.signOut({ scope: 'others' })
      if (error) throw error
      setResult('Other sessions cannot renew. Existing access tokens work until they expire.')
    } catch {
      setResult('Could not sign out other devices. Please try again.')
    } finally {
      setPending(false)
    }
  }
  return (
    <div>
      <Button type="button" variant="outline" disabled={pending} onClick={signOutOthers} className="min-h-11 max-w-full whitespace-normal">
        <LogOut aria-hidden />
        {pending ? 'Signing out…' : 'Sign out other devices'}
      </Button>
      {result && <p role="status" className="mt-2 text-sm text-ink-muted">{result}</p>}
    </div>
  )
}
