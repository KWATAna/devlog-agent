import nextEnv from '@next/env';

nextEnv.loadEnvConfig(process.cwd(),process.env.NODE_ENV === 'development');

async function publish() {
  const endpoint = new URL(process.env.DEVLOG_INTERNAL_URL || 'http://127.0.0.1:3000');
  const secret = process.env.DEVLOG_CRON_SECRET?.trim();
  if (!secret || endpoint.protocol !== 'http:' || !['127.0.0.1','localhost','[::1]'].includes(endpoint.hostname)
      || endpoint.username || endpoint.password) throw new Error('Configure a cron secret and a loopback DevLog URL.');

  const response = await fetch(new URL('/api/internal/status-update/publish',endpoint),{
    method:'POST',headers:{Authorization:'Bearer '+secret},redirect:'error',signal:AbortSignal.timeout(115_000),
  });
  if (!response.ok) throw new Error('DevLog publisher returned HTTP '+response.status+'.');
  const result = await response.json() as {state?:string;reason?:string;error?:string};
  switch (result.state) {
    case 'sent':
    case 'already_sent':
    case 'in_progress':
      console.log('Slack status:',result.state);
      return;
    case 'skipped':
      if (['outside_morning_window','missing_daily_plan'].includes(result.reason ?? '')) {
        console.log('Slack status skipped:',result.reason);
        return;
      }
      break;
  }
  throw new Error('Slack delivery failed or its acknowledgement is missing. Check DevLog delivery status.');
}

await publish().catch(error => {
  console.error(error instanceof Error ? error.message : 'Could not reach the DevLog publisher.');
  process.exitCode = 1;
});
