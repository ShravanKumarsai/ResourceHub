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
  const toggle = page.getByRole('button', { name: 'Equipment guides' })
  await toggle.press('Enter')
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('#equipment-guides')).toBeVisible()
  await toggle.press('Space')
  await expect(page.locator('#equipment-guides')).toBeHidden()
  const guide = page.locator('#how-it-works')
  await guide.getByRole('button', { name: 'Return' }).press('Enter')
  await expect(guide.getByRole('button', { pressed: true })).toHaveAccessibleName('Return')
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

test('Practice repair moves a sample to the next choice with keyboard controls', async ({page}) => {
  await page.setViewportSize({width:320,height:700})
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.goto('/', {waitUntil:'networkidle'})
  const sample = page.getByRole('region',{name:'Interactive booking sample'})
  const writes:string[] = []
  page.on('request',request=>{ if(request.method() === 'POST') writes.push(new URL(request.url()).pathname) })
  await sample.getByRole('combobox').selectOption('15:00')
  await sample.getByRole('button',{name:'Save sample choices'}).press('Enter')
  await sample.getByRole('button',{name:'Review as manager'}).press('Enter')
  const finish = sample.getByRole('button',{name:'Finish sample repair'})
  await expect(finish).toBeDisabled()
  await sample.getByRole('checkbox').press('Space')
  await finish.press('Enter')
  await expect(sample.getByRole('status')).toHaveText(/Second choice confirmed · 15:00 IST/)
  await sample.getByRole('button',{name:'See activity'}).press('Enter')
  await expect(sample.getByText(/Backup confirmed at 15:00/)).toBeVisible()
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:800})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  await sample.getByRole('button',{name:'Reset'}).press('Enter')
  await expect(sample.getByRole('combobox')).toHaveValue('13:00')
  expect(writes).toEqual([])
})

test('Time search preserves the date and duration in a shared catalogue link', async ({page})=>{
  await page.setViewportSize({width:1440,height:850})
  await page.goto('/explore?date=2029-03-05&minutes=120&start=10%3A00&until=14%3A00',{waitUntil:'networkidle'})
  const rail = page.getByRole('complementary',{name:'Filters'})
  const cost = rail.locator('summary').filter({ hasText: 'Cost' })
  await cost.press('Enter')
  await expect(rail.getByRole('radio', { name: 'No charge' })).toBeVisible()
  await cost.press('Space')
  await expect(rail.getByRole('radio', { name: 'No charge' })).toBeHidden()
  await expect(rail.getByLabel('Date',{exact:true})).toHaveValue('2029-03-05')
  await expect(rail.getByLabel('Session length')).toHaveValue('120')
  await rail.getByLabel('Session length').selectOption('90')
  await expect(page).toHaveURL(/minutes=90/)
  await page.goBack()
  await expect(rail.getByLabel('Session length')).toHaveValue('120')
})
