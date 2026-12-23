import { expect, test } from '@playwright/test'

// Opt-in only. This completes an approved booking on a disposable local stack.
const booking = process.env.RH_TEST_HANDOVER_BOOKING
const email = process.env.RH_TEST_STUDENT_EMAIL
const password = process.env.RH_TEST_STUDENT_PASSWORD

test('a stale checkout stays open with an error and the actual loan can be returned', async ({ page, context, baseURL }) => {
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
})
