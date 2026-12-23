import Link from 'next/link'
import { ChevronDown, ArrowUpRight, ScanLine } from 'lucide-react'
import { getLandingInventory } from '@/lib/resources/queries'
import { Categories } from './discovery'
import styles from './landing.module.css'

export async function CategorySelector() {
  const inventory = await getLandingInventory()
  if (!inventory?.total) return null
  return (
    <div className={styles.category}>
      <select name="category" className="h-11 w-full appearance-none truncate pr-6 text-sm font-medium" aria-label="Category">
        <option value="">All categories</option>
        {inventory.categories.map(([name]) => <option key={name} value={name}>{name}</option>)}
      </select>
      <ChevronDown size={16} aria-hidden className="pointer-events-none absolute right-0" />
    </div>
  )
}

export async function Suggestions() {
  const inventory = await getLandingInventory()
  const suggestions = [...new Set(inventory?.resources.filter(r => r.availability !== 'unavailable')
    .map(r => r.name.trim()).filter(name => name.length && name.length <= 150))].slice(0, 3)
  if (!suggestions.length) return null
  return (
    <div className={styles.examples}>
      <span>Try</span>
      {suggestions.map(word => (
        <Link key={word} title={word} href={`/explore?q=${encodeURIComponent('"' + word + '"')}`}>{word}</Link>
      ))}
    </div>
  )
}

export async function InventoryLink() {
  const inventory = await getLandingInventory()
  if (!inventory?.total) return null
  const campuses = inventory.institutions.length
  return (
    <Link className={styles.spotlight} href="/explore">
      <ScanLine size={17} aria-hidden />
      {inventory.total} {inventory.total === 1 ? 'listing' : 'listings'} · {campuses} {campuses === 1 ? 'institution' : 'institutions'}
      <ArrowUpRight size={15} aria-hidden />
    </Link>
  )
}

export async function LiveCategories() {
  const inventory = await getLandingInventory()
  return inventory?.total ? <Categories counts={inventory.categories} /> : null
}
