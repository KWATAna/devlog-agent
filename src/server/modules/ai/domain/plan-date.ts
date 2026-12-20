export const PLAN_TIME_ZONE = 'Europe/Kyiv';
const formatter = new Intl.DateTimeFormat('en-CA',{timeZone:PLAN_TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit'});

export const planDate = (date: Date) => formatter.format(date);

export function previousPlanDate(today: string) {
  const calendar = new Date(today+'T00:00:00Z');
  calendar.setUTCDate(calendar.getUTCDate()-1);
  return calendar.toISOString().slice(0,10);
}
