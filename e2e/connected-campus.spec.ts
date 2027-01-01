import { expect, test, type Page } from '@playwright/test'

test.use({viewport:{width:360,height:740},hasTouch:true,isMobile:true,reducedMotion:'reduce'})
test.beforeEach(({baseURL})=>{
  test.skip(!process.env.RH_TEST_STUDENT_EMAIL,'Use a disposable Supabase account')
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1')
})

async function signInAt(page:Page,path:string) {
  await page.goto(path,{waitUntil:'networkidle'})
  await expect(page).toHaveURL(/\/login\?next=/)
  await page.fill('#login-email',process.env.RH_TEST_STUDENT_EMAIL!)
  await page.fill('#login-password',process.env.RH_TEST_STUDENT_PASSWORD!)
  await page.locator('button[type=submit]').tap()
  await expect(page).toHaveURL(path,{timeout:30000})
  await expect(page.getByRole('button',{name:'Account and workspaces'})).toBeVisible()
}

test('direct sign-in, mobile More, membership and application disputes keep the workspace',async({page})=>{
  await signInAt(page,'/training')
  await page.getByRole('navigation',{name:'Student shortcuts'}).getByRole('link',{name:'More'}).tap()
  await page.locator('main').getByRole('link',{name:'Memberships'}).tap()
  await expect(page.getByRole('heading',{level:1,name:'Memberships'})).toBeVisible()
  await page.locator('main').getByRole('link',{name:'My applications'}).tap()
  await page.getByRole('link',{name:'Application disputes'}).tap()
  await expect(page.getByRole('heading',{name:'Application disputes'})).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
})

test('university comparison and device saves work with mobile filters',async({page})=>{
  await page.goto('/universities',{waitUntil:'networkidle'})
  const cards=page.locator('main article')
  // WebKit can reach network idle while the streamed directory still shows its skeleton.
  await expect(cards.nth(1)).toBeVisible({timeout:30000})
  await expect(cards.first().locator('h3')).toBeInViewport()
  await expect(page.getByRole('button',{name:'Filters',exact:true})).toHaveAttribute('aria-expanded','false')
  const campus=await cards.first().locator('h3').innerText()
  await cards.first().getByRole('button',{name:'Save',exact:true}).tap()
  await cards.first().getByRole('checkbox').check()
  await cards.nth(1).getByRole('checkbox').check()
  await expect(page.getByRole('heading',{name:'Compare universities · 2 of 3'})).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  await page.reload({waitUntil:'networkidle'})
  await page.getByRole('button',{name:'Filters & saved'}).tap()
  await page.locator('main select').filter({has:page.locator('option[value=saved]')}).selectOption('saved')
  await expect(cards).toHaveCount(1)
  await expect(cards.first().locator('h3')).toHaveText(campus)
})

test('project lead can revise a proposal and reuse it in an application',async({page})=>{
  await signInAt(page,'/projects')
  await page.getByRole('button',{name:'New project'}).tap()
  const sheet = page.getByRole('dialog',{name:'New project'})
  await sheet.getByLabel('Title',{exact:true}).fill('Materials '+Date.now())
  const initial = 'Measure surfaces of samples with a microscope.'
  await sheet.getByLabel('Proposal').fill(initial)
  await sheet.getByLabel(/Planning budget/).fill('500')
  await sheet.getByRole('button',{name:'Create project'}).tap()
  await page.getByText('Edit proposal or status').tap()
  const updated = 'Measure five sample surfaces with a microscope.'
  await page.locator('textarea[name=proposal]').fill(updated)
  await page.getByLabel('Project status').selectOption('on hold')
  await page.getByRole('button',{name:'Save revision'}).tap()
  await page.getByText(/Revision 1 · active/).tap()
  await expect(page.getByText(initial,{exact:true})).toBeVisible()
  await page.getByRole('link',{name:'Apply for equipment'}).tap()
  await expect(page.locator('textarea[name=proposal]')).toHaveValue(updated)
})
