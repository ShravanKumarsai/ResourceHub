import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

for (const path of ['/', '/login', '/register', '/explore', '/hi', '/lite']) {
  test('Mobile layout and accessibility on ' + path, async ({page}) => {
    const response = await page.goto(path)
    expect(response?.ok()).toBeTruthy()
    expect(response?.headers()['content-security-policy']).toContain("frame-ancestors 'none'")
    await expect(page.getByRole('heading',{level:1}).first()).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect?.getComputedTiming().iterations === 1).map(a => a.finished.catch(() => undefined))))
    const results = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()
    expect(results.violations.map(v => [v.id,v.nodes.map(n=>[n.target,n.failureSummary])])).toEqual([])
    await page.setViewportSize({width:320,height:700})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  })
}

test('Only a generic offline page is returned on network loss', async ({page,context}) => {
  await page.goto('/')
  const manifest = await page.request.get('/manifest.webmanifest')
  expect((await manifest.json()).display).toBe('standalone')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
  await context.setOffline(true)
  const response = await page.goto('/student/bookings')
  expect(response?.status()).toBe(503)
  await expect(page.getByRole('heading',{name:'Check your connection'})).toBeVisible()
})

test('Private workspaces and downloads require sign-in', async ({request})=>{
  for(const path of ['/student/bookings','/owner/dashboard','/institution/dashboard','/api/account/export','/institution/reports/download']){
    const response = await request.get(path,{maxRedirects:0})
    expect([303,307,308,401,403]).toContain(response.status())
  }
})

test('Discovery supports reduced motion, keyboard search and the booking guide', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/', { waitUntil: 'networkidle' })
  const guide = page.locator('#how-it-works')
  await guide.getByRole('button', { name: 'Return' }).press('Enter')
  await expect(guide.getByRole('heading', { name: 'Complete your handover' })).toBeVisible()
  const field = page.getByRole('textbox', { name: 'Search equipment and spaces' })
  await field.fill('first term')
  await field.press('Escape')
  await expect(field).toHaveValue('')
  await expect(field).toBeFocused()
  await field.fill('test & measurement')
  await field.press('Enter')
  await expect(page.getByRole('textbox', { name: 'Search resources' })).toHaveValue('test & measurement')
  expect(new URL(page.url()).searchParams.get('q')).toBe('test & measurement')
})

test('Desktop landing waits for intent before loading dynamic routes', async ({ page }) => {
  await page.setViewportSize({ width: 1380, height: 870 })
  const prefetched: string[] = []
  page.on('request', request => {
    if (request.headers()['next-router-prefetch']) prefetched.push(new URL(request.url()).pathname)
  })
  await page.goto('/', { waitUntil: 'networkidle' })
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(prefetched).toEqual([])
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Explore', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Search resources' })).toBeVisible()
})
