import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test('university discovery supports mobile navigation and keyboard search', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 })
  await page.goto('/', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Open navigation menu' }).click()
  await page.getByRole('navigation', { name: 'Mobile', exact: true }).getByRole('link', { name: 'Universities' }).click()
  await expect(page.getByRole('heading', { name: 'Universities', level: 1 })).toBeVisible()
  await page.waitForLoadState('networkidle')
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
  expect(results.violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])])).toEqual([])
  for (const width of [320, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  const search = page.getByRole('searchbox')
  await search.fill('Delhi & Goa')
  await search.press('Enter')
  await page.waitForURL('**/universities?*')
  expect(new URL(page.url()).searchParams.get('q')).toBe('Delhi & Goa')
})

test('a manager can set visitor prices and review the public application paths', async ({ page, baseURL }) => {
  const id = process.env.RH_TEST_HANDOVER_RESOURCE
  const email = process.env.RH_TEST_OWNER_EMAIL
  const password = process.env.RH_TEST_OWNER_PASSWORD
  test.skip(!id || !email || !password, 'Requires disposable local manager and equipment')
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1')
  await page.setViewportSize({ width: 320, height: 760 })
  await page.goto('/login', { waitUntil: 'networkidle' })
  await page.fill('#login-email', email!)
  await page.fill('#login-password', password!)
  await page.locator('button[type=submit]').click()
  await page.waitForURL('**/owner/dashboard')
  const path = '/owner/access?resource=' + id
  await page.goto(path, { waitUntil: 'networkidle' })
  const mode = page.getByLabel('Who can book')
  await expect(mode).toHaveValue('internal')
  const save = page.getByRole('button', { name: 'Save access & pricing' })
  try {
    await mode.selectOption('external')
    await page.getByLabel('Visitor rate').fill('150')
    await page.getByLabel('Partner student rate').fill('0')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    await save.click()
    await expect(page.getByText('Access and pricing saved.')).toBeVisible()
    // More than one university can offer external access.
    await page.goto('/resources/' + id)
    const campus = await page.locator('main a[href^="/universities/"]').first().getAttribute('href')
    expect(campus).toBeTruthy()
    await page.goto('/universities?audience=researcher')
    await page.locator('main a[href="' + campus + '"]').click()
    const row = page.getByRole('article').filter({ has: page.locator('a[href^="/resources/' + id + '"]') })
    await expect(row).toContainText('₹150 / hour')
    await expect(row).toContainText('Partner student No charge')
    await expect(row.getByRole('link', { name: 'Visiting student' })).toHaveAttribute('href', /kind=visit&institution=.+&resource=.+/)
    await expect(row.getByRole('link', { name: 'Research application' })).toHaveAttribute('href', /kind=researcher&institution=.+&resource=.+/)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    await row.getByRole('heading').getByRole('link').click()
    await expect(page.getByText('Open to external applications').first()).toBeVisible()
  } finally {
    await page.goto(path, { waitUntil: 'networkidle' })
    await mode.selectOption('internal')
    await save.click()
    await expect(page.getByText('Access and pricing saved.')).toBeVisible()
  }
})
