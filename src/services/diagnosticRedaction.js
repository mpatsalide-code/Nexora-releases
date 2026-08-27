const REDACTED = '<redacted>';
const SENSITIVE_KEY = /^(?:authorization|proxy-authorization|cookie|set-cookie|token|access[_-]?token|refresh[_-]?token|api[_-]?key|key|password|passwd|username|user)$/i;
const URL_KEY = /(?:url|uri)$/i;

export function redactDiagnosticUrl(value = '') {
  const source = String(value || '');
  try {
    const parsed = new URL(source);
    if (parsed.username) parsed.username = REDACTED;
    if (parsed.password) parsed.password = REDACTED;
    const segments = parsed.pathname.split('/');
    const mediaIndex = segments.findIndex((segment) => /^(?:live|movie|series)$/i.test(segment));
    if (mediaIndex >= 0) {
      if (segments[mediaIndex + 1]) segments[mediaIndex + 1] = REDACTED;
      if (segments[mediaIndex + 2]) segments[mediaIndex + 2] = REDACTED;
      parsed.pathname = segments.join('/');
    }
    for (const [name, queryValue] of Array.from(parsed.searchParams.entries())) {
      if (SENSITIVE_KEY.test(name)) parsed.searchParams.set(name, REDACTED);
      else if (URL_KEY.test(name) && /^(?:https?|file):/i.test(queryValue)) parsed.searchParams.set(name, redactDiagnosticUrl(queryValue));
    }
    return parsed.toString();
  } catch {
    return source
      .replace(/(\/(?:live|movie|series)\/)[^/\s?#]+\/[^/\s?#]+(?=\/)/gi, `$1${REDACTED}/${REDACTED}`)
      .replace(/([?&](?:username|user|password|passwd|token|access_token|refresh_token|api_key|apikey|key)=)[^&\s#]*/gi, `$1${REDACTED}`);
  }
}

export function redactDiagnosticValue(value, key = '', seen = new WeakMap()) {
  if (typeof value === 'string') {
    if (SENSITIVE_KEY.test(key)) return REDACTED;
    if (URL_KEY.test(key) || /\/(?:live|movie|series)\//i.test(value)) return redactDiagnosticUrl(value);
    return value;
  }
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return '[circular]';
  seen.set(value, true);
  if (Array.isArray(value)) return value.map((child) => redactDiagnosticValue(child, '', seen));
  return Object.fromEntries(Object.entries(value).map(([childKey, child]) => [
    childKey,
    SENSITIVE_KEY.test(childKey) ? REDACTED : redactDiagnosticValue(child, childKey, seen),
  ]));
}
