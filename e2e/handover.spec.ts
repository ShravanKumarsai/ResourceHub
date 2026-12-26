import { expect, test } from '@playwright/test'

// Opt-in only. This completes an approved booking on a disposable local stack.
const booking = process.env.RH_TEST_HANDOVER_BOOKING
const email = process.env.RH_TEST_STUDENT_EMAIL
const password = process.env.RH_TEST_STUDENT_PASSWORD
const ownerEmail = process.env.RH_TEST_OWNER_EMAIL
const ownerPassword = process.env.RH_TEST_OWNER_PASSWORD

test('a stale checkout stays open with an error and the actual loan can be returned', async ({ page, browser, context, baseURL }) => {
  test.setTimeout(240_000)
  test.skip(!booking || !email || !password, 'Requires a local handover fixture')
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1')
  await page.setViewportSize({ width: 320, height: 690 })
  await page.goto('/login', { waitUntil: 'networkidle' })
  await page.fill('#login-email', email!)
  await page.fill('#login-password', password!)
  await page.locator('button[type=submit]').click()
  await page.waitForURL('**/student/dashboard')
  await page.goto('/student/bookings')
  await page.locator(`a[href="/student/handover#booking-${booking}"]`).click()

  const other = await context.newPage()
  await other.goto('/student/handover')
  for (const tab of [page, other]) {
    await tab.locator(`#booking-${booking}`).getByRole('button', { name: 'Check out' }).click()
    const dialog = tab.getByRole('dialog')
    await expect(dialog.getByText('Confirm checkout')).toBeDisabled()
    await dialog.getByRole('checkbox').first().check()
    await dialog.getByLabel('Notes').fill('Checked the accessories')
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  }

  const dialog = page.getByRole('dialog')
  await dialog.getByText('Confirm checkout').click()
  const loan = page.locator(`#booking-${booking}`)
  await expect(loan.getByText(/Return by/)).toBeVisible()
  const stale = other.getByRole('dialog')
  await stale.getByText('Confirm checkout').click()
  await expect(stale.getByRole('alert')).toBeVisible()
  await expect(stale.getByLabel('Notes')).toHaveValue('Checked the accessories')
  await expect(other.getByText('Checked out', { exact: true })).toHaveCount(0)
  await other.close()

  await expect(loan.getByText(/Awaiting manager verification/)).toBeVisible()
  const manager = ownerEmail && ownerPassword
    ? await browser.newPage({ baseURL, viewport: { width: 320, height: 720 } }) : null
  const record = manager?.getByRole('article').filter({ hasText: booking! })
  if (manager && record) {
    await manager.goto('/login', { waitUntil: 'networkidle' })
    await manager.fill('#login-email', ownerEmail!)
    await manager.fill('#login-password', ownerPassword!)
    await manager.locator('button[type=submit]').click()
    await manager.waitForURL('**/owner/dashboard')
    await manager.getByRole('link', { name: /Review handovers/ }).click()
    await record.getByRole('button', { name: 'Verify checkout' }).click()
    const inspection = manager.getByRole('dialog')
    await expect(inspection.getByRole('button', { name: 'Verify checkout' })).toBeDisabled()
    await inspection.getByRole('radio', { name: 'Good' }).check()
    expect(await inspection.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    await inspection.getByRole('button', { name: 'Verify checkout' }).click()
    await expect(inspection).toHaveCount(0)
    await expect(record).toHaveCount(0)
    await page.reload()
    await expect(loan.getByText(/Checkout verified/)).toBeVisible()
  }

  await loan.getByRole('button', { name: 'Return resource' }).click()
  await dialog.getByRole('checkbox').first().check()
  await dialog.getByLabel('Condition', { exact: true }).selectOption('damaged')
  await expect(dialog.getByText('Confirm return')).toBeDisabled()
  await dialog.getByLabel('Notes').fill('Staging fixture has visible damage')
  await dialog.getByText('Confirm return').click()
  await expect(loan).toHaveCount(0)
  await page.reload()
  const receipt = page.getByRole('listitem').filter({ hasText: booking! })
  await expect(receipt.getByText('Staging fixture has visible damage')).toBeVisible()
  await expect(receipt.getByText(/Returned on time/)).toBeVisible()
  await expect(receipt.getByText(/Awaiting manager confirmation/)).toBeVisible()
  if (manager && record) {
    await manager.getByRole('button', { name: 'Refresh', exact: true }).click()
    await record.getByRole('button', { name: 'Confirm return' }).click()
    const inspection = manager.getByRole('dialog')
    await inspection.getByRole('radio', { name: 'Minor wear' }).check()
    const submit = inspection.getByRole('button', { name: 'Confirm return' })
    await expect(submit).toBeDisabled()
    await inspection.getByLabel(/Inspection notes/).fill('Surface scuff only. Housing intact.')
    await submit.click()
    await expect(inspection).toHaveCount(0)
    await manager.getByRole('button', { name: 'Returns confirmed' }).click()
    await expect(record.getByText('Condition differs from student report')).toBeVisible()
    await expect(record.getByRole('button', { name: 'Confirm return' })).toHaveCount(0)
    await page.reload()
    await expect(receipt.getByText(/Return confirmed · Minor wear/)).toBeVisible()
    await expect(receipt.getByText('Staging fixture has visible damage')).toBeVisible()
    await expect(receipt.getByText('Surface scuff only. Housing intact.')).toBeVisible()
    await manager.close()
  }
})
