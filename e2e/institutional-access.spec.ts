import { expect, test } from '@playwright/test'

test('signed-out researchers keep their university and equipment through sign-in and registration', async ({page}) => {
  await page.setViewportSize({width: 320, height: 720})
  const params = '?kind=researcher&institution=13000000-0000-4000-b000-000000000001&resource=13000000-0000-4000-b000-000000000002'
  await page.goto('/access' + params, {waitUntil: 'networkidle'})
  await expect(page).toHaveURL('/login' + params)
  await page.getByRole('link', {name:'Create an account'}).first().click()
  await expect(page).toHaveURL('/register' + params)
  await expect(page.getByRole('radio', {name:/Researcher/})).toBeChecked()
  await expect(page.locator('#reg-institution')).toHaveCount(0)
  await expect(page.getByLabel('Email address')).toBeVisible()
  await page.getByRole('radio', {name:/Student/}).check()
  await expect(page.getByLabel('Home institution')).toBeVisible()
  await page.getByRole('radio', {name:/Institution/}).check()
  await expect(page.locator('#reg-institution')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.getByRole('link', {name:'Log in'}).click()
  await expect(page).toHaveURL('/login' + params)
})
