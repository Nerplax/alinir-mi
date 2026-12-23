export type PriceInfo = { store?:string; seenOn?:string };
export type PriceChecks = { count:number; latest?:number; mine:boolean };

export function marketDay(at=Date.now()) {
  return new Intl.DateTimeFormat('sv-SE',{
    timeZone:'Europe/Istanbul',year:'numeric',month:'2-digit',day:'2-digit',
  }).format(at);
}

export function validSeenOn(day:string, today=marketDay()) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day<'2000-01-01'||day>today)return false;
  const date=new Date(day+'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===day;
}

export function priceQuote(item:{price:number;priceInfo?:PriceInfo}) {
  return JSON.stringify([item.price,item.priceInfo?.store??'',item.priceInfo?.seenOn??'']);
}

export function freshnessDay(info?:PriceInfo, checks?:PriceChecks) {
  const reported=info?.seenOn;
  const confirmed=checks?.latest ? marketDay(checks.latest) : undefined;
  return [reported,confirmed].filter((day):day is string=>!!day).sort().at(-1);
}

export function isOldPrice(day:string, today=marketDay()) {
  return (Date.parse(today)-Date.parse(day))/86_400_000>=7;
}
