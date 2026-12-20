import { expect,test } from '../support/e2e-fixtures';

test('keeps the list bounded and loads additional virtual rows on scroll', async ({page,app}) => {
  await page.setViewportSize({width:1280,height:900});
  for (let n=1;n<=48;n++) {
    const response = await page.request.post(app.baseURL+'/api/tasks',{data:{title:'Scroll task '+n}});
    expect(response.status()).toBe(201);
  }
  const offsets: string[] = [];
  page.on('request',request => {
    const url = new URL(request.url());
    if (url.pathname === '/api/tasks') offsets.push(url.searchParams.get('offset') ?? 'unpaged');
  });
  await page.goto(app.baseURL);
  const scroll = page.getByRole('region',{name:'Scrollable tasks'});
  await expect(scroll.getByRole('button',{name:/Scroll task 48\b/})).toBeVisible({timeout:2500});
  expect(offsets).toEqual(['0']);
  const dimensions = await scroll.evaluate(element => ({height:element.clientHeight,scroll:element.scrollHeight}));
  expect(dimensions.height).toBeLessThan(520);
  expect(dimensions.scroll).toBeGreaterThan(dimensions.height);
  expect(await scroll.getByRole('button',{name:/Scroll task/}).count()).toBeLessThan(16);
  await scroll.evaluate(element => {element.scrollTop=element.scrollHeight;});
  await expect.poll(() => offsets).toContain('16');
  await expect(scroll.getByRole('button',{name:/Scroll task 32\b/})).toBeVisible();
  await expect(scroll.getByRole('button',{name:/Scroll task 48\b/})).toHaveCount(0);
  await scroll.getByRole('button',{name:/Scroll task 32\b/}).click();
  await expect(page.getByRole('region',{name:'Task details'}).getByRole('heading',{name:'Scroll task 32'})).toBeVisible();
  await page.getByLabel('Status filter').selectOption('done');
  await expect(page.getByText('No tasks match this status')).toBeVisible();
  await page.getByLabel('Status filter').selectOption('');
  await expect(scroll.getByRole('button',{name:/Scroll task 48\b/})).toBeVisible();
});

test('searches beyond the first page and navigates a matching subtask independently', async ({page,app}) => {
  const {task:parent} = await (await page.request.post(app.baseURL+'/api/tasks',{
    data:{title:'Archive import',status:'done'},
  })).json();
  const authoredManually = {title:'Validate headers',description:'Rare keyword in description',priority:'high'};
  await page.goto(app.baseURL+'/?taskId='+parent.id);
  const details = page.getByRole('region',{name:'Task details'});
  await details.getByRole('button',{name:'Add subtask'}).click();
  const modal = page.getByRole('dialog');
  await modal.getByLabel('Title').fill(authoredManually.title);
  await modal.getByLabel('Description').fill(authoredManually.description);
  await modal.getByRole('button',{name:'Save subtask'}).click();
  await expect(modal).toBeHidden();
  const scroll = page.getByRole('region',{name:'Scrollable tasks'});
  await expect(scroll.getByRole('button',{name:/Validate headers/})).toBeVisible();

  for (let n=1;n<=32;n++) {
    expect((await page.request.post(app.baseURL+'/api/tasks',{
      data:{title:'Batch import '+n},
    })).status()).toBe(201);
  }
  await page.goto(app.baseURL);
  await expect(scroll.getByRole('button',{name:/Validate headers/})).toHaveCount(0);
  const search = page.getByRole('searchbox',{name:'Search tasks'});
  await search.fill('nothing matches');
  await search.fill('rare keyword');
  await page.getByLabel('Status filter').selectOption('todo');
  const child = scroll.getByRole('button',{name:/Validate headers/});
  await expect(child).toBeVisible();
  await expect(search).toHaveValue('rare keyword');
  await page.reload();
  await expect(search).toHaveValue('rare keyword');
  await child.press('Enter');
  await expect(details.getByRole('heading',{name:'Validate headers'})).toBeVisible();
  const parentKey = 'DEV-'+parent.id.slice(0,6).toUpperCase();
  await scroll.getByRole('link',{name:'Open parent task '+parentKey}).press('Enter');
  await expect(details.getByRole('heading',{name:'Archive import'})).toBeVisible();
  await details.getByRole('button',{name:'Validate headers',exact:true}).click();
  await expect(details.getByRole('heading',{name:'Validate headers'})).toBeVisible();
  await expect(search).toHaveValue('rare keyword');
  await search.fill('missing query');
  await expect(page.getByText('No matching tasks')).toBeVisible();
  await page.getByRole('button',{name:'Clear search'}).click();
  await expect(search).toHaveValue('');
  await expect(page.getByLabel('Status filter')).toHaveValue('todo');

  const requested = page.waitForRequest(request => {
    const url = new URL(request.url());
    return url.pathname === '/api/tasks' && url.searchParams.get('offset') === '16' &&
      url.searchParams.get('q') === 'Batch';
  });
  await search.fill('Batch');
  await expect(page).toHaveURL(/q=Batch/);
  await expect(scroll.getByRole('button',{name:/Batch import 32\b/})).toBeVisible();
  await scroll.evaluate(element => {element.scrollTop=element.scrollHeight;});
  await requested;
});
