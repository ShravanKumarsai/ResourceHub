'use client'

import { useState } from 'react'
import { Search } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { Command as Palette, CommandInput, CommandList, CommandItem } from '@/components/ui/command'
import { NAV } from '@/lib/nav'
import type { Role } from '@/lib/types'

export default function WorkspaceSearch({ role, close }: { role: Role; close: () => void }) {
  const [query, setQuery] = useState('')
  const router = useRouter()
  function navigate(href: string) {
    close()
    router.push(href)
  }
  return (
    <Palette shouldFilter={false}>
      <CommandInput autoFocus value={query} onValueChange={setQuery} aria-label="Find pages or search equipment" placeholder="Find pages or equipment" />
      <CommandList className="max-h-[min(18rem,42dvh)] overscroll-contain">
        {NAV[role].flatMap(group => group.items)
          .filter(item => item.label.toLowerCase().includes(query.trim().toLowerCase()))
          .map(item => <CommandItem value={item.href} key={item.href} onSelect={() => navigate(item.href)}><item.icon />{item.label}</CommandItem>)}
        <CommandItem value="catalogue-search" className="wrap-anywhere" onSelect={() => navigate((role === 'student' ? '/student/explore' : '/explore') + '?q=' + encodeURIComponent(query.trim()))}>
          <Search /> Search equipment {query.trim()}
        </CommandItem>
      </CommandList>
    </Palette>
  )
}
