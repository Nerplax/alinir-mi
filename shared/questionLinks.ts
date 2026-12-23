const questionRoute = /^\/q\/([a-z0-9][a-z0-9-]{0,79})$/i;

export function questionIdFromPath(path: string) {
  return questionRoute.exec(path)?.[1];
}

export function questionPath(id: string) {
  return '/q/' + encodeURIComponent(id);
}

export function questionAppLink(id: string) {
  return 'alinirmi://question/' + encodeURIComponent(id);
}

export function questionIdFromAppLink(url: string) {
  const prefix = 'alinirmi://question/';
  return url.startsWith(prefix) ? questionIdFromPath('/q/' + url.slice(prefix.length)) : undefined;
}
