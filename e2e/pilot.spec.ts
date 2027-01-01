import sharp from 'sharp'
import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// Use only the seeded local Supabase accounts, including when running a single spec.
const phone = { width: 360, height: 740 }
test.use({ viewport: phone, hasTouch: true, isMobile: true, reducedMotion: 'reduce' })

test.beforeEach(async ({ baseURL }) => {
  test.skip(!process.env.RH_TEST_HANDOVER_RESOURCE, 'Requires the disposable handover fixture')
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1')
})

async function signIn(page: Page, role: 'STUDENT' | 'OWNER' | 'ADMIN') {
  const workspace = role === 'ADMIN' ? 'institution' : role.toLowerCase()
  await page.goto(role === 'ADMIN' ? '/institution/login' : '/login', { waitUntil: 'networkidle' })
  await page.fill('#login-email', process.env['RH_TEST_' + role + '_EMAIL']!)
  await page.fill('#login-password', process.env['RH_TEST_' + role + '_PASSWORD']!)
  await page.locator('button[type=submit]').tap()
  await page.waitForURL('**/' + workspace + '/dashboard')
}

async function checkPhone(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(phone.width)
  const results = await new AxeBuilder({ page }).include('main')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
  expect(results.violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])])).toEqual([])
}

test('research profile, proposal, INR adjustments and private CSV survive navigation', async ({ page }) => {
  await signIn(page, 'STUDENT')
  await page.goto('/projects', { waitUntil: 'networkidle' })
  await expect(page.getByRole('heading', { name: 'Research projects', level: 1 })).toBeVisible()
  await checkPhone(page)

  // Compare the same form before and after landscape reflow within one engine.
  // No baselines containing account details are persisted in the repository.
  await page.getByRole('button',{name:'New project'}).tap()
  const form = page.getByRole('dialog',{name:'New project'})
  const capture = () => form.screenshot({ animations: 'disabled', caret: 'hide', scale: 'css' })
  await expect(form).toBeVisible()
  await page.evaluate(()=>document.fonts.ready)
  // Visibility can precede the last frame of the sheet's 1rem entrance.
  // Measure both portraits only after the sheet fills the same viewport.
  const bounds = { x: 0, y: 0, ...phone }
  await expect.poll(() => form.boundingBox()).toEqual(bounds)
  const before = await capture()
  await page.setViewportSize({ width: phone.height, height: phone.width })
  await expect(form).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(phone.height)
  await page.setViewportSize(phone)
  await expect.poll(() => form.boundingBox()).toEqual(bounds)
  const after = await capture()
  // GPU rasterization after rotation can round a few border pixels by one channel level.
  const pixels = await Promise.all([before,after].map(img=>sharp(img).ensureAlpha().raw().toBuffer()))
  const stable = pixels[0].length===pixels[1].length && pixels[0].every((value,i)=>Math.abs(value-pixels[1][i])<=1)
  if (!stable) {
    await test.info().attach('portrait-before', { body: before, contentType: 'image/png' })
    await test.info().attach('portrait-after', { body: after, contentType: 'image/png' })
  }
  expect(stable, 'The project form should recover its portrait layout').toBe(true)

  await page.keyboard.press('Escape')
  await expect(form).toBeHidden()
  const affiliation = page.getByLabel('Affiliation')
  const orcid = page.getByLabel(/ORCID iD/)
  await orcid.fill('0000-0002-1825-0098')
  await page.getByRole('button', { name: 'Save profile' }).tap()
  await expect(page.getByRole('alert').filter({ hasText: 'Check the ORCID digits' })).toBeVisible()
  await affiliation.fill('Local materials laboratory')
  await affiliation.press('Tab')
  await expect(orcid).toBeFocused()
  await orcid.fill('0000-0002-1825-0097')
  await page.getByRole('button', { name: 'Save profile' }).tap()
  await expect(page.getByText('Changes saved.', { exact: true })).toBeVisible()
  await page.reload({ waitUntil: 'networkidle' })
  await expect(affiliation).toHaveValue('Local materials laboratory')
  await expect(orcid).toHaveValue('0000-0002-1825-0097')

  const title = 'Microscopy ' + randomUUID().slice(0, 8)
  await page.getByRole('button',{name:'New project'}).click()
  await page.getByLabel('Title', { exact: true }).fill(title)
  await page.getByLabel('Proposal').fill('Examine surface topology of polymer samples.')
  await page.getByLabel('Planning budget (₹)').fill('500')
  await page.getByRole('button', { name: 'Create project' }).tap()
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible()
  const id = new URL(page.url()).searchParams.get('id')
  expect(id).toBeTruthy()
  await expect(page.getByRole('link', { name: 'Apply for equipment' })).toHaveAttribute('href', '/access?kind=researcher&projectId=' + id)
  await page.getByLabel('Consumable or correction').fill('Slides')
  await page.getByLabel(/Amount in ₹/).fill('75.25')
  await page.getByRole('button', { name: 'Record adjustment' }).tap()
  await expect(page.getByText('₹424.75', { exact: true })).toBeVisible()
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.getByText('₹424.75', { exact: true })).toBeVisible()
  const href = await page.getByRole('link', { name: 'Statement CSV' }).getAttribute('href')
  expect(href).toBe('/projects/statement?id=' + id)
  const csv = await page.request.get(href!)
  expect(csv.status()).toBe(200)
  expect(csv.headers()['content-disposition']).toContain('resourcehub-' + id + '.csv')
  expect(csv.headers()['cache-control']).toContain('no-store')
  const body = await csv.text()
  expect(body).toContain(title)
  expect(body).toContain('"INR"')
  expect(body).toContain('424.75')
  expect(body).not.toContain('0000-0002-1825-0097')
  expect(body).not.toContain('Local materials laboratory')
})

test('manager saves grace period and cannot grant their own clearance', async ({ page }) => {
  await signIn(page, 'OWNER')
  const resource = process.env.RH_TEST_HANDOVER_RESOURCE!
  await page.goto('/owner/lab?resource=' + resource, { waitUntil: 'networkidle' })
  await expect(page.getByRole('heading', { name: 'Lab operations', level: 1 })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Resource' })).toHaveValue(resource)
  await expect(page.getByRole('heading', { name: 'Calibration & safety' })).toBeVisible()
  await checkPhone(page)
  const grace = page.getByLabel('Grace (minutes)')
  const minutes = Math.min(120, Number(await grace.inputValue()) + 5)
  await grace.fill(String(minutes))
  await page.getByRole('button', { name: 'Save rules' }).tap()
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible()
  await page.reload({ waitUntil: 'networkidle' })
  await expect(grace).toHaveValue(String(minutes))
  await page.goto('/institution/lab')
  await expect(page).toHaveURL(/\/auth\/status\?institution_access=denied/)
  await expect(page.getByRole('heading', { name: 'Inspection reviews' })).toHaveCount(0)
})

test('administrator without MFA cannot delegate access or verify a university', async ({ page }) => {
  await signIn(page, 'ADMIN')
  await page.goto('/institution/pilot', { waitUntil: 'networkidle' })
  await expect(page.getByRole('link', { name: /Set up two-step verification/ })).toHaveAttribute('href', '/institution/access')
  await expect(page.getByRole('button', { name: 'Assign reviewer' })).toHaveCount(0)
  await page.goto('/operator', { waitUntil: 'networkidle' })
  await expect(page.getByRole('heading', { name: '404', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'University verification' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Verify domain' })).toHaveCount(0)
})
