import { expect,test } from '../support/e2e-fixtures';

test('E01 creates, edits, persists across restart and deletes from the UI', async ({page,app}) => {
  await page.goto(app.baseURL);
  await page.getByRole('button',{name:'New task'}).click();
  const modal = page.getByRole('dialog');
  await modal.getByLabel('Title').fill('Draft release notes');
  await modal.getByLabel('Description').fill('Describe the release.');
  await modal.getByRole('button',{name:'Save task'}).click();
  const detail = page.getByRole('region',{name:'Task details'});
  await expect(detail.getByRole('heading',{name:'Draft release notes'})).toBeVisible();
  await detail.getByRole('button',{name:'Edit',exact:true}).click();
  await modal.getByLabel('Title').fill('Publish release notes');
  await modal.getByLabel('Status').selectOption('in-progress');
  await modal.getByLabel('Priority').selectOption('high');
  await modal.getByRole('button',{name:'Save task'}).click();
  await expect(detail.getByRole('heading',{name:'Publish release notes'})).toBeVisible();
  const search = new URL(page.url()).search;
  await app.restart();
  await page.goto(app.baseURL + search);
  await expect(detail.getByRole('heading',{name:'Publish release notes'})).toBeVisible();
  await expect(detail.getByText('In progress',{exact:true})).toBeVisible();
  await expect(detail.getByText('High',{exact:true})).toBeVisible();
  await detail.getByRole('button',{name:'Delete',exact:true}).click();
  await modal.getByRole('button',{name:'Delete task'}).click();
  await expect(page.getByText('No tasks yet')).toBeVisible();
});

test('E02 filters, sorts and opens a task with the keyboard at 375px', async ({page,app}) => {
  const api = (data:object) => page.request.post(app.baseURL+'/api/tasks',{data});
  for (const data of [
    {title:'High todo',priority:'high'},{title:'Low todo',priority:'low'},{title:'Done task',status:'done'},
  ]) expect((await api(data)).status()).toBe(201);
  await page.setViewportSize({width:375,height:850});
  await page.goto(app.baseURL);
  const tasks = page.getByRole('region',{name:'Tasks',exact:true});
  await tasks.getByLabel('Status filter').selectOption('todo');
  await tasks.getByLabel('Sort tasks').selectOption('priority');
  const rows = tasks.getByRole('list').getByRole('button');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('High todo');
  await tasks.getByRole('button',{name:'Switch to ascending sort'}).click();
  await expect(rows.first()).toContainText('Low todo');
  await rows.first().focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region',{name:'Task details'}).getByRole('heading',{name:'Low todo'})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button',{name:'New task'}).click();
  await expect(page.getByRole('dialog').getByLabel('Title')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button',{name:'New task'})).toBeFocused();
});
