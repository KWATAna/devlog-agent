import { expect,test } from '../support/e2e-fixtures';

test.use({aiMode:'unconfigured'});
test('E05 missing credentials show a configuration error and leave CRUD available', async ({page,app}) => {
  await page.goto(app.baseURL);
  await page.getByRole('button',{name:'New task'}).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Title').fill('Keep CRUD available');
  await dialog.getByRole('button',{name:'Save task'}).click();
  await page.getByRole('button',{name:'Plan my day',exact:true}).click();
  const response = page.waitForResponse(value => value.request().method() === 'POST' && value.url().endsWith('/api/ai/prioritize'));
  await page.getByRole('button',{name:'Recommend next tasks'}).click();
  expect((await response).status()).toBe(503);
  await expect(page.getByRole('complementary',{name:'AI workspace'}).getByRole('alert')).toContainText('OPENAI_API_KEY');
  const details = page.getByRole('region',{name:'Task details'});
  await details.getByRole('button',{name:'Edit',exact:true}).click();
  await dialog.getByLabel('Title').fill('Still working');
  await dialog.getByRole('button',{name:'Save task'}).click();
  await expect(details.getByRole('heading',{name:'Still working'})).toBeVisible();
  await details.getByRole('button',{name:'Delete',exact:true}).click();
  await dialog.getByRole('button',{name:'Delete task'}).click();
  await expect(page.getByText('No tasks yet')).toBeVisible();
});
