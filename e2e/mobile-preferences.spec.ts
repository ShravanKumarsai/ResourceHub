import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test('keyboard access and browser preferences survive a reload', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/preferences', { waitUntil: 'networkidle' })
  await page.getByRole('checkbox', { name: /^Larger text/ }).press('Space')
  await page.getByRole('checkbox', { name: /^Low data/ }).press('Space')
  await page.getByRole('button', { name: 'Save preferences' }).press('Enter')
  await page.waitForURL('**/preferences?saved=1')
  await expect(page.locator('html')).toHaveAttribute('data-large-text', 'true')
  await expect(page.locator('html')).toHaveAttribute('data-quiet', 'true')
  await expect(page.locator('html')).toHaveAttribute('data-data-saver', 'true')
  await page.getByRole('combobox', { name: /Settings and offline notices/ }).selectOption('hi')
  await expect(page.getByRole('heading', { name: 'सुगम्यता और इंस्टॉलेशन' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  const audit = await new AxeBuilder({ page })
    .include('main')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([])
  await page.goto('/login', { waitUntil: 'networkidle' })
  await expect(page.locator('figure img')).toHaveCount(0)
})

test('offline reader unlocks a local reference without fetching a private page', async ({
  page,
  context,
  baseURL,
}) => {
  test.skip(!baseURL || new URL(baseURL).hostname !== '127.0.0.1', 'Use only local browser storage')
  await page.goto('/offline', { waitUntil: 'networkidle' })
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await page.evaluate(async () => {
    const path = '/offline-reference-v1.js'
    const module = await import(path)
    await module.saveReference(
      'only for this test',
      { id: 'lab-fixture', date: '2030-01-01', start: '09:00', end: '11:00' },
      'Local test',
    )
  })
  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('#offline-fallback')).toBeVisible()
  await page.getByLabel('Offline passphrase').fill('only for this test')
  await page.getByRole('button', { name: 'Unlock reference' }).click()
  await expect(page.getByRole('status')).toContainText('lab-fixture')
  await page.getByRole('button', { name: 'Lock', exact: true }).click()
  await expect(page.getByRole('status')).toBeEmpty()
})

test('changes can be undone and removing a local reference requires a second choice', async ({ page }) => {
  await page.goto('/preferences', { waitUntil: 'networkidle' })
  const motion = page.getByRole('checkbox', { name: /^Reduce motion/ })
  await motion.check()
  await page.getByRole('button', { name: 'Undo changes' }).click()
  await expect(motion).not.toBeChecked()
  await page.goto('/offline', { waitUntil: 'networkidle' })
  await page.getByLabel('Offline passphrase').fill('sample passphrase')
  await page.getByRole('button', { name: 'Remove copy' }).click()
  await expect(page.getByLabel('Offline passphrase')).toHaveValue('')
  await page.getByRole('button', { name: 'Keep copy' }).click()
  await expect(page.getByRole('button', { name: 'Confirm removal' })).toHaveCount(0)
})

test('Tamil settings and catalogue keep language and search across navigation', async ({page}) => {
  await page.setViewportSize({width:320,height:740})
  await page.goto('/preferences', {waitUntil:'networkidle'})
  await page.getByRole('combobox', {name:/Settings and offline notices/}).selectOption('ta')
  await page.getByRole('button',{name:'அமைப்புகளைச் சேமி'}).click()
  await page.waitForURL('**/preferences?saved=1')
  await page.getByRole('link',{name:'கருவிகளைத் தமிழில் தேடுங்கள்'}).click()
  await page.getByRole('searchbox').fill('நுண்ணோக்கி')
  await page.getByRole('button',{name:'தேடு',exact:true}).click()
  await page.waitForURL('**/ta?**')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await page.getByRole('link',{name:'English'}).click()
  await expect(page.getByRole('searchbox')).toHaveValue('நுண்ணோக்கி')
})
