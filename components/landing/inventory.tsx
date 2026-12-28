import { RouteLink as Link } from '@/components/ui/route-link'
import { ChevronDown, LayoutGrid } from 'lucide-react'
import { getLandingInventory } from '@/lib/resources/queries'
import type { Resource } from '@/lib/types'
import { Categories } from './discovery'
import styles from './landing.module.css'

// Both sections use the same cached listing objects. Only display each photo once.
export function spotlightResource(resources: Resource[]) {
  return resources.find(item => item.availability !== 'unavailable' && !item.underRepair) ?? resources[0]
}

export async function CategorySelector() {
  const inventory = await getLandingInventory()
  if (!inventory?.total) return null
  return (
    <div className={styles.category}>
      <LayoutGrid size={16} aria-hidden className="pointer-events-none absolute left-3" />
      <select name="category" className="h-11 w-full appearance-none truncate px-9 text-sm font-medium" aria-label="Category">
        <option value="">All categories</option>
        {inventory.categories.map(([name]) => <option key={name} value={name}>{name}</option>)}
      </select>
      <ChevronDown size={16} aria-hidden className="pointer-events-none absolute right-3" />
    </div>
  )
}

export async function Suggestions() {
  const inventory = await getLandingInventory()
  const suggestions = [...new Set(inventory?.resources.filter(r => r.availability !== 'unavailable' && !r.underRepair)
    .map(r => r.name.trim()).filter(name => name.length && name.length <= 150))].slice(0, 3)
  if (!suggestions.length) return <div className={styles.examples}>
    <Link href="/explore">Browse all resources</Link>
  </div>
  return (
    <div className={styles.examples}>
      <span>Try</span>
      {suggestions.map(word => (
        <Link key={word} title={word} href={`/explore?q=${encodeURIComponent('"' + word + '"')}`}>{word}</Link>
      ))}
    </div>
  )
}

export async function LiveCategories() {
  const inventory = await getLandingInventory()
  return <Categories counts={inventory?.categories ?? []} />
}
