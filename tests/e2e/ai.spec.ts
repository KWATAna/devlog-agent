import { expect,test } from '../support/e2e-fixtures';

test('E03 recommends current unfinished tasks and opens one from the result', async ({page,app}) => {
  const api = (data:object) => page.request.post(app.baseURL+'/api/tasks',{data});
  await api({title:'Fix session timeout',priority:'high'});
  await api({title:'Resolved task',priority:'high',status:'done'});
  await page.goto(app.baseURL);
  const panel = page.getByRole('complementary',{name:'AI workspace'});
  await panel.getByRole('button',{name:'Recommend next tasks'}).click();
  const recommendation = panel.getByRole('button',{name:'Fix session timeout',exact:true});
  await expect(recommendation).toBeVisible();
  await expect(panel.getByText('High priority and ready to work on.')).toBeVisible();
  await expect(panel.getByText('Resolved task')).toHaveCount(0);
  await recommendation.click();
  await expect(page.getByRole('region',{name:'Task details'}).getByRole('heading',{name:'Fix session timeout'})).toBeVisible();
  expect((await (await page.request.get(app.baseURL+'/api/tasks')).json()).tasks).toHaveLength(2);
});

test('E04 resumes clarification after reload, cancels without writing, then creates a selected pair once', async ({page,app}) => {
  const created = await page.request.post(app.baseURL+'/api/tasks',{data:{title:'Fix session timeout'}});
  const {task} = await created.json();
  const endpoint = app.baseURL+'/api/tasks/'+task.id;
  const count = async () => (await (await page.request.get(endpoint)).json()).children.length;
  await page.goto(app.baseURL+'/?taskId='+task.id);
  const panel = page.getByRole('complementary',{name:'AI workspace'});
  async function generate(reload = false) {
    await panel.getByRole('button',{name:'Generate breakdown'}).click();
    await expect(panel.getByLabel('Who experiences the timeout?')).toBeVisible();
    if (reload) {
      await page.getByRole('region',{name:'Tasks',exact:true}).getByRole('button',{name:/Fix session timeout/}).click();
      await expect(page).toHaveURL(/aiRunId=/);
      await page.reload();
    }
    await panel.getByLabel('Who experiences the timeout?').fill('Signed-in users');
    await panel.getByRole('button',{name:'Continue',exact:true}).click();
    await expect(panel.getByRole('heading',{name:'Proposed subtasks'})).toBeVisible();
    expect(await count()).toBe(0);
  }
  await generate(true);
  await panel.getByRole('button',{name:'Cancel',exact:true}).click();
  expect(await count()).toBe(0);
  await generate();
  await panel.getByRole('checkbox',{name:'Test idle sessions'}).uncheck();
  await panel.getByRole('button',{name:'Edit Reproduce expiry'}).click();
  await panel.getByLabel('Title',{exact:true}).fill('Reproduce active-session expiry');
  const sent = page.waitForRequest(request => request.method() === 'POST' && request.url() === endpoint+'/subtasks');
  await panel.getByRole('button',{name:'Create 2 subtasks'}).click();
  const confirmation = (await sent).postDataJSON();
  await expect(panel.getByText('Created 2 subtasks.')).toBeVisible();
  expect(await count()).toBe(2);
  const replay = await page.request.post(endpoint+'/subtasks',{data:confirmation});
  expect(replay.status()).toBe(200);
  expect(await count()).toBe(2);
});
