import { taskCode } from '@/contracts/task-code';
import { expect,test } from '../support/e2e-fixtures';

test('E03 recommends current unfinished tasks and opens one from the result', async ({page,app}) => {
  const api = (data:object) => page.request.post(app.baseURL+'/api/tasks',{data});
  const {task} = await (await api({title:'Fix session timeout',priority:'high'})).json();
  await api({title:'Resolved task',priority:'high',status:'done'});
  await page.goto(app.baseURL);
  const panel = page.getByRole('complementary',{name:'AI workspace'});
  await panel.getByRole('button',{name:'Recommend next tasks'}).click();
  const recommendation = panel.getByRole('button',{name:/Fix session timeout/});
  await expect(recommendation).toBeVisible();
  await expect(recommendation).toContainText('DEV-'+task.id.slice(0,6).toUpperCase());
  await expect(recommendation).toContainText('To do');
  await expect(recommendation).toContainText('High');
  await expect(panel.getByText('High priority and ready to work on.')).toBeVisible();
  await expect(panel.getByText('Resolved task')).toHaveCount(0);
  await panel.getByRole('button',{name:'Plan my day'}).click();
  await recommendation.click();
  let generated = 0;
  page.on('request',request => {
    if (request.method() === 'POST' && request.url().endsWith('/api/ai/prioritize')) generated++;
  });
  await page.reload();
  await expect(recommendation).toBeVisible();
  expect(generated).toBe(0);
  await panel.getByRole('button',{name:'Regenerate'}).click();
  await expect(panel.getByRole('button',{name:'Regenerate'})).toBeEnabled();
  expect(generated).toBe(1);
  const details = page.getByRole('region',{name:'Task details'});
  await expect(details.getByRole('heading',{name:'Fix session timeout'})).toBeVisible();
  expect((await (await page.request.get(app.baseURL+'/api/tasks')).json()).tasks).toHaveLength(2);
  await details.getByRole('button',{name:'Delete',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Delete task'}).click();
  await expect(panel.getByText('Task unavailable')).toBeVisible();
  await expect(recommendation).toHaveCount(0);
  await expect(details).toHaveCount(0);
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
  await expect(page.getByRole('region',{name:'Scrollable tasks'})
    .getByRole('button',{name:/Reproduce active-session expiry/})).toBeVisible();
});

test('links exact task titles and keeps Next aligned with the saved plan', async ({page,app}) => {
  const create = async (title:string,status:string,priority:string) => {
    const response = await page.request.post(app.baseURL+'/api/tasks',{data:{title,status,priority}});
    expect(response.status()).toBe(201);
    return (await response.json()).task as {id:string;title:string};
  };
  const done = await create('Finish [CSV] importer','done','low');
  const inProgress = await create('Review CSV headers','in-progress','medium');
  const next = await create('Build export','todo','high');
  const panel = page.getByRole('region',{name:'Status update'});
  const plan = () => page.request.post(app.baseURL+'/api/ai/prioritize',{data:{}});
  expect((await plan()).status()).toBe(200);
  let priorityRequests = 0;
  page.on('request',request => {
    if (request.method() === 'POST' && request.url().endsWith('/api/ai/prioritize')) priorityRequests++;
  });
  await page.goto(app.baseURL+'/?aiTab=status');
  await panel.getByRole('button',{name:'Generate update'}).click();
  const nextSection = panel.getByRole('heading',{name:'Next',exact:true});
  await expect(nextSection).toBeVisible();
  for (const task of [done,inProgress,next]) {
    await expect(panel.getByRole('link',{name:taskCode(task.id)+' — '+task.title,exact:true}))
      .toHaveAttribute('href','?taskId='+task.id);
  }
  expect(priorityRequests).toBe(0);
  await page.context().grantPermissions(['clipboard-read','clipboard-write'],{origin:app.baseURL});
  await panel.getByRole('button',{name:'Copy message'}).click();
  await expect(panel.getByText('Copied.',{exact:true})).toHaveAttribute('role','status');
  const copied = panel.getByRole('button',{name:'Message copied'});
  await expect(copied.locator('.lucide-check')).toHaveCSS('animation-duration','0.24s');

  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  expect(clipboard).toContain('• '+taskCode(next.id)+' — Build export');
  const taskUrl = app.baseURL+'/?taskId='+next.id;
  expect(clipboard).toContain(taskUrl);
  const richLink = await page.evaluate(async url => {
    const [item] = await navigator.clipboard.read();
    const html = await (await item.getType('text/html')).text();
    const parsed = new DOMParser().parseFromString(html,'text/html');
    return [...parsed.querySelectorAll('a')].find(link => link.href === url)?.textContent;
  },taskUrl);
  expect(richLink).toBe(taskCode(next.id)+' — '+next.title);
  await expect(panel.getByRole('button',{name:'Copy message'}).locator('.lucide-copy')).toBeVisible();

  const replacement = await create('Verify export checksum','todo','high');
  expect((await plan()).status()).toBe(200);
  await page.reload();
  await expect(panel.getByRole('link',{name:taskCode(replacement.id)+' — '+replacement.title})).toBeVisible();
  await expect(panel.getByRole('link',{name:/Build export/})).toHaveCount(0);
  await panel.getByRole('link',{name:/Verify export checksum/}).click();
  await expect(page.getByRole('region',{name:'Task details'}).getByRole('heading',{name:replacement.title})).toBeVisible();
});

test('sends the visible draft only after confirming the configured Slack channel', async ({page,app}) => {
  expect((await page.request.post(app.baseURL+'/api/ai/status-update',{data:{}})).status()).toBe(200);
  let deliveries = 0;
  const acknowledgement = Promise.withResolvers<void>();
  const delivery = {state:'sent',channelLabel:'#engineering',sentAt:'2026-12-02T06:00:00Z',error:null,retryAt:null};
  await page.route('**/api/ai/status-update/send',async route => {
    if (route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toMatchObject({runId:expect.any(String),draftVersion:expect.stringMatching(/^[0-9a-f]{64}$/)});
      deliveries++;
      await acknowledgement.promise;
      await route.fulfill({json:delivery});
    } else {
      await route.fulfill({json:{configured:true,channelLabel:'#engineering',delivery:deliveries ? delivery : null}});
    }
  });
  await page.setViewportSize({width:375,height:812});
  await page.goto(app.baseURL+'/?aiTab=status');
  const draft = page.getByRole('article',{name:'Slack draft'});
  await expect(draft.locator('header').getByRole('button',{name:'Copy message'})).toBeVisible();
  const send = draft.locator('header').getByRole('button',{name:'Send to Slack'});
  await send.click();
  const confirmation = page.getByRole('dialog',{name:'Send to Slack?'});
  await expect(confirmation).toContainText('#engineering');
  await confirmation.getByRole('button',{name:'Cancel'}).click();
  expect(deliveries).toBe(0);
  await send.click();
  try {
    await confirmation.getByRole('button',{name:'Send update'}).click();
    await expect(confirmation.getByRole('button',{name:'Sending…'}).locator('.lucide-loader-circle')).toBeVisible();
  } finally {
    acknowledgement.resolve();
  }
  await expect(draft.getByText('Sent to #engineering at',{exact:false})).toBeVisible();
  const sent = draft.getByRole('button',{name:'Sent to Slack'});
  await expect(sent).toBeDisabled();
  await expect(sent.locator('.lucide-check')).toHaveCSS('animation-duration','0.24s');
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(sent.locator('.lucide-check')).toHaveCSS('animation-name','none');
  expect(deliveries).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
