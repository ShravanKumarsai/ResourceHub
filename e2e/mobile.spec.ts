import { expect, test } from '@playwright/test'

// Touch emulation against seeded loopback Supabase. These are browser-engine
// checks, not physical devices or a proxy for on-device paint timings.
test.use({ hasTouch: true, isMobile: true, deviceScaleFactor: 2 })

const roles = {
  student: { key: 'STUDENT', destination: 'Bookings', route: 'bookings' },
  owner: { key: 'OWNER', destination: 'Requests', route: 'requests' },
  institution: { key: 'ADMIN', destination: 'Reports', route: 'reports' },
}

for (const [role, { key, destination, route }] of Object.entries(roles)) {
  test(role + ' dashboard touch, search and navigation', async ({ page, browserName, baseURL }) => {
    const email = process.env['RH_TEST_' + key + '_EMAIL']
    const password = process.env['RH_TEST_' + key + '_PASSWORD']
    test.skip(!email || !password || !process.env.RH_TEST_HANDOVER_RESOURCE, 'Requires disposable local workspace accounts')
    expect(new URL(baseURL!).hostname).toBe('127.0.0.1')
    await page.setViewportSize(browserName === 'webkit' ? {width: 375, height: 667} : {width: 360, height: 740})
    await page.goto(role === 'institution' ? '/institution/login' : '/login', { waitUntil: 'networkidle' })
    await page.fill('#login-email', email!)
    await page.fill('#login-password', password!)
    await page.locator('button[type=submit]').tap()
    await page.waitForURL('**/' + role + '/dashboard')
    const main = page.locator('main#main')
    await expect(main.locator('h1').first()).toBeVisible()
    await expect(main.getByRole('alert')).toHaveCount(0)
    await page.waitForLoadState('networkidle')

    const tabs = page.getByRole('navigation', { name: /shortcuts$/i })
    const scripts: string[] = []
    const refreshes: string[] = []
    page.on('request', request => {
      const { pathname } = new URL(request.url())
      if (request.resourceType() === 'script' && pathname.startsWith('/_next/')) scripts.push(pathname)
      if (pathname === '/' + role + '/dashboard' && request.headers().rsc) refreshes.push(pathname)
    })
    await page.evaluate(() => window.scrollTo({ top: 300, behavior: 'instant' }))
    await tabs.getByRole('link', {name:'Home'}).tap()
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
    await page.getByRole('button', { name: 'Search workspace' }).tap()
    const dialog = page.getByRole('dialog', { name: 'Search workspace' })
    const input = dialog.getByRole('combobox')
    await expect(input).toBeFocused()
    expect(scripts).toEqual([])
    expect(refreshes).toEqual([])
    await input.fill('microscope')
    await expect(dialog.getByRole('option', {name:'Search equipment microscope'})).toBeVisible()
    await input.fill('')
    await input.press('ArrowDown')
    await expect(dialog.getByRole('option').nth(1)).toHaveAttribute('aria-selected','true')
    await dialog.getByRole('button', {name:'Close'}).tap()
    await expect(dialog).toBeHidden()

    await page.getByRole('button', { name:'Open navigation', exact:true }).tap()
    await page.getByRole('button', { name:'Close navigation', exact:true }).tap()
    await expect(page.getByRole('navigation',{name:'Main',exact:true})).toBeHidden()
    await tabs.getByRole('link',{name:destination,exact:true}).tap()
    await page.waitForURL('**/' + role + '/' + route)
    await tabs.getByRole('link',{name:'Home'}).tap()
    await page.waitForURL('**/' + role + '/dashboard')
    await expect(main.locator('h1').first()).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
}

test('Touch search keeps a selected session when opening catalogue filters', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/', { waitUntil: 'networkidle' })
  const form = page.getByRole('search', { name: 'Find resources' })
  await form.getByRole('button', { name: 'Any date' }).tap()
  const picker = page.getByRole('dialog', { name: 'Plan a session' })
  await picker.getByRole('button', { name: 'Tomorrow' }).tap()
  const date = await picker.getByLabel('Date (IST)').inputValue()
  expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  await picker.getByRole('button', { name: 'Apply date' }).tap()
  await expect(picker).toBeHidden()
  await form.getByRole('textbox').fill('lab')
  await form.getByRole('button', { name: 'Search', exact: true }).tap()
  const query = page.getByRole('textbox', { name: 'Search resources' })
  await expect(query).toHaveValue('lab')
  await page.getByRole('button', { name: /^Filters/ }).tap()
  const filters = page.getByRole('dialog', { name: 'Filters' })
  await expect(filters.getByLabel('Date', { exact: true })).toHaveValue(date)
  await filters.getByRole('button', { name: 'Apply filters' }).tap()
  await expect(filters).toBeHidden()
  await expect(query).toHaveValue('lab')
  expect(new URL(page.url()).searchParams.get('date')).toBe(date)
})
