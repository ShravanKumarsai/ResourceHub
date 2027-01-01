import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

test.use({viewport:{width:320,height:740},hasTouch:true,isMobile:true,reducedMotion:'reduce'})

test('guided demo handles mistakes and all three roles on a small screen',async ({page})=>{
  await page.goto('/demo',{waitUntil:'networkidle'})
  const choices = page.getByRole('group',{name:'Choose an action'}).getByRole('button')
  for (const [role,answers] of [
    ['Student',[0,1,0]], ['Lab manager',[1,0,1]], ['Administrator',[1,0,0]],
  ] as const) {
    await page.getByRole('button',{name:role,exact:true}).tap()
    for (const answer of answers) {
      await choices.nth(1-answer).tap()
      await expect(page.getByText('Try again.',{exact:true})).toBeVisible()
      await choices.nth(answer).tap()
      await page.getByRole('button',{name:/Next decision|Finish practice/}).tap()
    }
    await expect(page.getByRole('heading',{name:'Practice complete'})).toBeVisible()
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  }
  await page.goto('/status')
  await expect(page.getByRole('heading',{name:'Live checks'})).toBeVisible()
  await expect(page.getByText(/listings accepting requests$|^Availability unknown$/).first()).toBeVisible()
})

test('private support replies persist and closed tickets can reopen',async ({page,baseURL})=>{
  test.skip(!process.env.RH_TEST_HANDOVER_RESOURCE, 'Requires local Supabase fixture')
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1')
  await page.goto('/login',{waitUntil:'networkidle'})
  await page.fill('#login-email',process.env.RH_TEST_STUDENT_EMAIL!)
  await page.fill('#login-password',process.env.RH_TEST_STUDENT_PASSWORD!)
  await page.locator('button[type=submit]').tap()
  await page.waitForURL('**/student/dashboard')
  await page.goto('/support',{waitUntil:'networkidle'})
  const topic = 'Private issue '+randomUUID().slice(0,8)
  await page.getByLabel('Subject',{exact:true}).fill(topic)
  await page.getByLabel('Message',{exact:true}).fill('Help with my booking')
  await page.getByRole('button',{name:'Open ticket'}).tap()
  await expect(page.getByRole('heading',{name:topic})).toBeVisible()
  await page.getByLabel('Your reply').fill('My follow-up')
  await page.getByRole('button',{name:'Send reply'}).tap()
  await expect(page.locator('#conversation ol').getByText('My follow-up',{exact:true})).toBeVisible()
  await page.reload({waitUntil:'networkidle'})
  await expect(page.locator('#conversation ol').getByText('My follow-up',{exact:true})).toBeVisible()
  await page.getByRole('checkbox',{name:/issue is resolved/}).check()
  await page.getByRole('button',{name:'Close ticket'}).tap()
  await expect(page.getByRole('button',{name:'Reopen and send'})).toBeVisible()
  await page.getByLabel('Your reply').fill('One more question')
  await page.getByRole('button',{name:'Reopen and send'}).tap()
  await expect(page.locator('#conversation ol').getByText('One more question',{exact:true})).toBeVisible()
  await page.getByRole('checkbox',{name:/issue is resolved/}).check()
  await page.getByRole('button',{name:'Close ticket'}).tap()
  await expect(page.getByRole('button',{name:'Reopen and send'})).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})
