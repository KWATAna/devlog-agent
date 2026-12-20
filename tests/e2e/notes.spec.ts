import { expect, test } from '../support/e2e-fixtures';

test('imports meeting notes, reviews evidence and applies only the selected change', async ({page,app},testInfo) => {
  const title = 'Implement ShelfLog CSV import';
  const {task} = await (await page.request.post(app.baseURL+'/api/tasks',{data:{title,status:'in-progress'}})).json();
  const {task:other} = await (await page.request.post(app.baseURL+'/api/tasks',{data:{title:'Finish author search',status:'in-progress'}})).json();
  const text = 'Author search is done. Importing the same CSV twice creates duplicate books.';
  const sourceUrl = 'https://docs.google.com/document/d/example/edit';
  await page.goto(app.baseURL);
  const workspace = page.getByRole('complementary',{name:'AI workspace'});
  await workspace.getByRole('button',{name:'Notes',exact:true}).click();
  await expect(page).toHaveURL(/aiTab=notes/);
  const note = workspace.getByRole('textbox',{name:'Meeting notes'});
  await workspace.locator('input[type=file]').setInputFiles({name:'standup.txt',mimeType:'text/plain',buffer:Buffer.from(text)});
  await expect(note).toHaveValue(text);
  await workspace.getByRole('button',{name:'Add source link'}).click();
  await workspace.getByRole('textbox',{name:'Source link'}).fill(sourceUrl);
  const preview = page.waitForResponse(r => r.url() === app.baseURL+'/api/ai/notes' && r.request().method() === 'POST');
  await workspace.getByRole('button',{name:'Analyze notes'}).click();
  const response = await preview;
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({sourceUrl,suggestions:expect.any(Array)});
  const done = workspace.getByRole('checkbox',{name:/Finish author search/});
  await expect(done).toBeVisible();
  await workspace.screenshot({path:testInfo.outputPath('notes-preview.png')});
  await done.uncheck();
  await expect(workspace.getByRole('checkbox',{name:/Prevent duplicate books/})).toBeChecked();
  const details = async (id:string) => (await page.request.get(app.baseURL+'/api/tasks/'+id)).json();
  expect((await details(task.id)).children).toHaveLength(0);
  const applied = page.waitForResponse(r => r.url() === app.baseURL+'/api/ai/notes/apply');
  await workspace.getByRole('button',{name:'Apply selected'}).click();
  expect((await applied).status()).toBe(200);
  const {children} = await details(task.id);
  expect(children).toHaveLength(1);
  await expect(workspace.getByRole('link',{name:/Prevent duplicate books/})).toHaveAttribute('href','?taskId='+children[0].id);
  expect((await details(other.id)).task.status).toBe('in-progress');
  await expect(page.getByRole('region',{name:'Scrollable tasks'}).getByRole('button',{name:/Prevent duplicate books/})).toBeVisible();
});

test('creates a standalone task for a deferred follow-up on an empty board', async ({page,app}) => {
  await page.goto(app.baseURL+'/?aiTab=notes');
  const workspace = page.getByRole('complementary',{name:'AI workspace'});
  const tab = workspace.getByRole('button',{name:'Notes',exact:true});
  await expect(tab).toHaveAttribute('aria-pressed','true');
  await expect(tab).toHaveCSS('box-shadow',/inset/);
  await workspace.getByRole('textbox',{name:'Meeting notes'}).fill(
    'Я помітив баг в авторизації. Це не пріоритетно, відкладемо, але треба буде створити задачу під це.',
  );
  await workspace.getByRole('button',{name:'Analyze notes'}).click();
  await expect(workspace.getByText('Create task',{exact:true})).toBeVisible();
  await expect(workspace.getByText('To do · Low priority')).toBeVisible();
  await expect(page.getByText('No tasks yet')).toBeVisible();
  await workspace.getByRole('button',{name:'Apply selected'}).click();
  const title = 'Виправити баг в авторизації';
  await expect(workspace.getByRole('link',{name:new RegExp(title)})).toBeVisible();
  const response = await page.request.get(app.baseURL+'/api/tasks');
  expect((await response.json()).tasks).toMatchObject([{title,parentId:null,status:'todo',priority:'low'}]);
});
