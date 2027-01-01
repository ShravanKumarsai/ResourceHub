import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const routes = ['/universities', '/access', '/projects', '/training', '/security']
const menu = (page: Page) => page.getByRole('navigation', { name: 'Main', exact: true })

async function login(page: Page, role: 'STUDENT' | 'ADMIN' | 'OWNER' | 'APPLICANT') {
  await page.goto(role === 'ADMIN' ? '/institution/login' : '/login', { waitUntil: 'networkidle' })
  await page.fill('#login-email', process.env['RH_TEST_' + role + '_EMAIL']!)
  await page.fill('#login-password', process.env['RH_TEST_' + role + '_PASSWORD']!)
  await page.locator('button[type=submit]').click()
  await page.waitForURL(role === 'APPLICANT' ? '**/auth/status*' : '**/dashboard')
}

test('guests can browse universities but cannot open private tools', async ({ page }) => {
  await page.goto('/universities')
  await expect(page.getByRole('heading', { name: 'Universities', level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Account and workspaces' })).toHaveCount(0)
  for (const route of routes.slice(1)) {
    await page.goto(route)
    await expect(page).toHaveURL(/\/login(\?|$)/)
  }
})

test.describe('shared workspace', () => {
  test.beforeEach(({ baseURL }) => {
    test.skip(!process.env.RH_TEST_HANDOVER_RESOURCE, 'Requires disposable Supabase accounts')
    expect(new URL(baseURL!).hostname).toBe('127.0.0.1')
  })
  test.use({ viewport: { width: 1366, height: 850 } })

  test('sidebar links keep the student signed in and mark the current page', async ({ page }) => {
    test.slow() // Five full-page accessibility scans across three viewport sizes.
    await login(page, 'STUDENT')
    for (const route of routes) {
      if (route === '/security') await menu(page).getByRole('button', { name: 'Account', exact: true }).click()
      await menu(page).locator('a[href="' + route + '"]').click()
      await expect(page).toHaveURL(new RegExp(route + '$'))
      await expect(menu(page).locator('[aria-current=page]')).toHaveAttribute('href', route)
      await expect(page.locator('main')).toHaveCount(1)
      await expect(page.locator('a[href="/login"], a[href="/register"]')).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Account and workspaces' })).toBeVisible()
      const axe = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
      expect.soft(axe.violations.map(v => [v.id, v.nodes.map(n => n.target)]), route).toEqual([])
      for (const width of [320, 768, 1366]) {
        await page.setViewportSize({ width, height: 850 })
        expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), route).toBeLessThanOrEqual(width)
      }
    }
    await expect(page.getByText('This session', { exact: true })).toHaveCount(1)
    await page.reload()
    await menu(page).getByRole('link', { name: 'Home', exact: true }).click()
    await expect(page).toHaveURL(/\/student\/dashboard$/)
    await page.getByRole('button', { name: 'Sign out', exact: true }).click()
    await expect(page).toHaveURL(/\/login$/)
    await page.goto('/security')
    await expect(page).toHaveURL(/\/login\?next=%2Fsecurity$/)
  })

  test('mobile menu, university details, filtering and equipment retain the shell', async ({page}) => {
    await page.setViewportSize({ width: 360, height: 760 })
    await login(page, 'STUDENT')
    for (const route of routes) {
      await page.getByRole('button', { name: 'Open navigation', exact: true }).click()
      if (route === '/security') await menu(page).getByRole('button', { name: 'Account', exact: true }).click()
      await menu(page).locator('a[href="' + route + '"]').click()
      await expect(page).toHaveURL(new RegExp(route + '$'))
      await expect(page.getByRole('navigation', { name: 'Student shortcuts' })).toBeVisible()
      await expect(menu(page)).toBeHidden()
      if (route === '/universities') {
        await page.getByRole('searchbox').fill('Local lab')
        await page.getByRole('searchbox').press('Enter')
        await page.locator('main a[href^="/universities/"]').first().click()
        await expect(page.getByRole('link', { name: 'Track applications' })).toBeVisible()
        await expect(page.getByRole('link', { name: 'Join as a student' })).toHaveCount(0)
        await expect(page.getByRole('link', { name: 'Student dashboard' })).toBeVisible()
      }
      if (route === '/training') {
        await page.getByRole('searchbox').fill('Nothing here')
        await expect(page.getByText(/No matches/)).toBeVisible()
        await page.getByRole('button', { name: 'Clear filters' }).click()
        await page.locator('main a[href^="/training?id="]').first().click()
        await expect(page.getByRole('heading', { name: 'Safe operation' })).toBeVisible()
      }
    }
  })

  for (const role of ['OWNER', 'ADMIN', 'APPLICANT'] as const) {
    test(role + ' sees only their workspace on shared routes', async ({ page, context, baseURL }) => {
      test.skip(!process.env['RH_TEST_' + role + '_EMAIL'], 'Missing account fixture')
      await login(page, role)
      await context.addCookies([{ name: 'rh_navigation', value: role === 'ADMIN' ? 'owner' : 'institution', url: baseURL! }])
      for (const route of ['/universities', '/projects', '/security', '/access']) {
        await page.goto(route)
        const home = role === 'ADMIN' ? '/institution/dashboard' : role === 'OWNER' ? '/owner/dashboard' : '/access'
        await expect(page.getByRole('link', { name: 'ResourceHub home', exact: true })).toHaveAttribute('href', home)
        await expect(menu(page).locator('a[href$="/dashboard"]')).toHaveCount(role === 'APPLICANT' ? 0 : 1)
      }
    })
  }

  test('revoking a different session requires confirmation and preserves this one', async ({ page, browser, baseURL }) => {
    test.skip(!process.env.RH_TEST_APPLICANT_EMAIL, 'Requires a disposable applicant')
    const other = await browser.newPage({ baseURL })
    try {
      await login(other, 'APPLICANT')
      await login(page, 'APPLICANT')
      await page.goto('/security', { waitUntil: 'networkidle' })
      const sessions = page.locator('#devices details').filter({ hasText: 'Confirm sign-out' })
      const before = await sessions.count()
      expect(before).toBeGreaterThan(0)
      await sessions.first().locator('summary').click()
      const check = sessions.first().getByRole('checkbox')
      const submit = sessions.first().getByRole('button', { name: 'Confirm sign-out' })
      await submit.click()
      expect(await check.evaluate(input => (input as HTMLInputElement).validity.valueMissing)).toBe(true)
      await expect(sessions).toHaveCount(before)
      await check.check()
      await submit.click()
      await expect(sessions).toHaveCount(before - 1)
      await page.reload()
      await expect(page.getByText('This session', { exact: true })).toBeVisible()
    } finally {
      await other.close()
    }
  })
})
