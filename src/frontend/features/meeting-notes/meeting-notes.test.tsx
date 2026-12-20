import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { AiWorkspace } from '@/frontend/widgets/ai-workspace';
import { updateWorkspaceUrl, useWorkspaceUrl } from '@/frontend/_pages/workspace/workspace-url';
import { taskKeys } from '@/frontend/entities/task';
import { TASK_A, TASK_A_ID, TASK_B_ID, RUN_ID, REQUEST_ID } from '../../../../tests/support/fixtures';

const text = 'Session timeout is fixed. Maybe add a load test. See the setup guide.';
const preview = {
  previewId:RUN_ID,
  suggestions:[
    {kind:'mark_done',id:TASK_A_ID,task:TASK_A,title:TASK_A.title,quote:'Session timeout is fixed.',needsReview:false},
    {kind:'create_subtask',id:TASK_B_ID,task:TASK_A,title:'Add a load test',quote:'Maybe add a load test.',needsReview:true},
    {kind:'existing',id:REQUEST_ID,task:{...TASK_A,id:TASK_B_ID,title:'Setup guide'},title:'Setup guide',quote:'See the setup guide.',needsReview:false},
  ],
};

function Workspace() {
  const {aiTab} = useWorkspaceUrl();
  return <AiWorkspace active={aiTab} onTab={tab => updateWorkspaceUrl({aiTab:tab})}
    selected={null} onClose={() => {}} onSelect={() => {}} runId={null} onRun={() => {}} createSubtasks={async () => {}} />;
}
function setup(handler: (path:string,body:unknown) => Response | Promise<Response>) {
  vi.stubGlobal('fetch',async (path:string,init?:RequestInit) => {
    if (path === '/api/ai/prioritize') return Response.json({today:null,yesterday:null});
    return handler(path,init?.body && JSON.parse(String(init.body)));
  });
  const client = new QueryClient({defaultOptions:{queries:{retry:false}}});
  render(<QueryClientProvider client={client}><Workspace /></QueryClientProvider>);
  return {client,user:userEvent.setup()};
}
afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null,'','/');
});

test('opens Notes by URL, reviews evidence and applies only the checked changes', async () => {
  window.history.replaceState(null,'','/?aiTab=notes');
  const sourceUrl = 'https://docs.example.com/december';
  const applied:unknown[] = [];
  const analyzed:unknown[] = [];
  const {client,user} = setup((path,body) => {
    if (path === '/api/ai/notes') {
      analyzed.push(body);
      return Response.json({...preview,sourceUrl});
    }
    if (path === '/api/ai/notes/apply') {
      applied.push(body);
      return Response.json({tasks:[{id:TASK_B_ID,title:'Add a load test'}]});
    }
    return new Response(null,{status:400});
  });
  client.setQueryData(taskKeys.detail(TASK_A_ID),{});
  client.setQueryData(taskKeys.list({sort:'createdAt',order:'desc'}),{});

  await user.type(screen.getByRole('textbox',{name:'Meeting notes'}),text);
  await user.click(screen.getByRole('button',{name:'Add source link'}));
  await user.type(screen.getByRole('textbox',{name:'Source link'}),sourceUrl);
  await user.click(screen.getByRole('button',{name:'Analyze notes'}));
  expect(await screen.findByRole('checkbox',{name:TASK_A.title})).toBeChecked();
  expect(screen.getByText(/Session timeout is fixed\./,{selector:'blockquote'})).toBeVisible();
  expect(screen.getByRole('checkbox',{name:'Add a load test'})).not.toBeChecked();
  expect(screen.getByRole('link',{name:/Setup guide/})).toHaveAttribute('href',expect.stringContaining('taskId='+TASK_B_ID));
  expect(screen.getAllByRole('checkbox')).toHaveLength(2);
  expect(screen.getByRole('link',{name:'Open source notes'})).toHaveAttribute('href',sourceUrl);
  await user.click(screen.getByRole('checkbox',{name:TASK_A.title}));
  expect(screen.getByRole('button',{name:'Apply selected'})).toBeDisabled();
  await user.click(screen.getByRole('checkbox',{name:'Add a load test'}));
  await user.click(screen.getByRole('button',{name:'Apply selected'}));
  expect(await screen.findByRole('link',{name:/Add a load test/})).toHaveAttribute('href',expect.stringContaining('taskId='+TASK_B_ID));
  expect(screen.getByRole('link',{name:'Open source notes'})).toHaveAttribute('href',sourceUrl);
  expect(analyzed).toEqual([{text,sourceUrl}]);
  expect(applied).toEqual([{previewId:RUN_ID,selectedIds:[TASK_B_ID]}]);
  expect(client.getQueryState(taskKeys.detail(TASK_A_ID))?.isInvalidated).toBe(true);
  expect(client.getQueryState(taskKeys.list({sort:'createdAt',order:'desc'}))?.isInvalidated).toBe(true);
});

test('imports a text file and sends an optional valid source URL with its contents', async () => {
  const requests:unknown[] = [];
  const {user} = setup((path,body) => {
    requests.push({path,body});
    return Response.json({previewId:RUN_ID,suggestions:[]});
  });
  await user.click(screen.getByRole('button',{name:'Notes'}));
  expect(window.location.search).toBe('?aiTab=notes');
  await user.upload(screen.getByLabelText('Import .txt',{selector:'input'}),new File([text],'minutes.txt',{type:'text/plain'}));
  expect(await screen.findByDisplayValue(text)).toBeVisible();
  await user.click(screen.getByRole('button',{name:'Add source link'}));
  const source = screen.getByRole('textbox',{name:'Source link'});
  await user.type(source,'file:///minutes.txt');
  expect(screen.getByRole('button',{name:'Analyze notes'})).toBeDisabled();
  await user.clear(source);
  await user.type(source,'https://docs.example.com/meeting');
  await user.click(screen.getByRole('button',{name:'Analyze notes'}));
  expect(await screen.findByText(/no suggested changes/i)).toBeVisible();
  expect(requests).toEqual([{path:'/api/ai/notes',body:{text,sourceUrl:'https://docs.example.com/meeting'}}]);
});

test('discards a late preview when the user edits its notes', async () => {
  let resolve!: (response:Response) => void;
  const {user} = setup(() => new Promise<Response>(done => {resolve = done;}));
  await user.click(screen.getByRole('button',{name:'Notes'}));
  const input = screen.getByRole('textbox',{name:'Meeting notes'});
  fireEvent.change(input,{target:{value:text}});
  await user.click(screen.getByRole('button',{name:'Analyze notes'}));
  fireEvent.change(input,{target:{value:'New notes'}});
  await act(async () => resolve(Response.json(preview)));
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Analyze notes'})).toBeEnabled();
});

test('retains a failed apply selection for retry and clears the preview on edit', async () => {
  const {user} = setup(path => path === '/api/ai/notes' ? Response.json(preview) :
    Response.json({error:{code:'REQUEST_FAILED',message:'Try again later.'}},{status:503}));
  await user.click(screen.getByRole('button',{name:'Notes'}));
  const input = screen.getByRole('textbox',{name:'Meeting notes'});
  fireEvent.change(input,{target:{value:text}});
  await user.click(screen.getByRole('button',{name:'Analyze notes'}));
  await user.click(await screen.findByRole('button',{name:'Apply selected'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('Try again later.');
  expect(screen.getByRole('checkbox',{name:TASK_A.title})).toBeChecked();
  fireEvent.change(input,{target:{value:'Replacement notes'}});
  await waitFor(() => expect(screen.queryByRole('button',{name:'Apply selected'})).not.toBeInTheDocument());
});

test('analyzes a Google Doc link alone and displays access errors from the server', async () => {
  const url = 'https://docs.google.com/document/d/example/edit?usp=sharing';
  const {user} = setup((path,body) => {
    expect(path).toBe('/api/ai/notes');
    expect(body).toEqual({text:'',sourceUrl:url});
    return Response.json({error:{code:'NOTE_SOURCE_UNAVAILABLE',message:'Check that the link allows viewing and downloading.'}},{status:422});
  });
  await user.click(screen.getByRole('button',{name:'Notes'}));
  await user.click(screen.getByRole('button',{name:'Add source link'}));
  const input = screen.getByRole('textbox',{name:'Source link'});
  const analyze = screen.getByRole('button',{name:'Analyze notes'});
  await user.type(input,'https://example.com/notes');
  expect(analyze).toBeDisabled();
  await user.clear(input);
  await user.type(input,url);
  expect(analyze).toBeEnabled();
  await user.click(analyze);
  expect(await screen.findByRole('alert')).toHaveTextContent('Check that the link allows viewing and downloading.');
});
