const REDACTED = '<redacted>';
const SENSITIVE_KEY = /^(?:authorization|proxy-authorization|cookie|set-cookie|token|access[_-]?token|refresh[_-]?token|api[_-]?key|key|password|passwd|username|user)$/i;
const NESTED_URL_KEY = /(?:url|uri)$/i;

function redactUrl(value) {
  const source = String(value || '');
  if (!source) return source;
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
      if (SENSITIVE_KEY.test(name)) {
        parsed.searchParams.set(name, REDACTED);
      } else if (NESTED_URL_KEY.test(name) && /^(?:https?|file):/i.test(queryValue)) {
        parsed.searchParams.set(name, redactUrl(queryValue));
      }
    }
    return parsed.toString();
  } catch {
    return source;
  }
}

function redactText(value) {
  let text = String(value ?? '');
  if (!text) return text;

  try {
    const decoded = decodeURIComponent(text);
    if (decoded !== text) text = decoded;
  } catch {
    // Mixed diagnostic text commonly contains stray percent characters.
  }

  text = text.replace(/\b(?:https?|file):\/\/[^\s"'<>]+/gi, (url) => redactUrl(url));
  text = text.replace(
    /(\/(?:live|movie|series)\/)[^/\s?#]+(?:\/[^/\s?#]*(?=\/|$))?/gi,
    `$1${REDACTED}/${REDACTED}`,
  );
  text = text.replace(
    /([?&](?:username|user|password|passwd|token|access_token|refresh_token|api_key|apikey|key)=)[^&\s#]*/gi,
    `$1${REDACTED}`,
  );
  text = text.replace(/(:\/\/)[^\s/:@]+:[^\s/@]+@/g, `$1${REDACTED}:${REDACTED}@`);
  return text;
}

function redactDiagnosticValue(value, key = '', seen = new WeakMap()) {
  if (typeof value === 'string') {
    if (SENSITIVE_KEY.test(key)) return REDACTED;
    return NESTED_URL_KEY.test(key) ? redactUrl(redactText(value)) : redactText(value);
  }
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return '[circular]';
  seen.set(value, true);
  if (Array.isArray(value)) return value.map((child) => redactDiagnosticValue(child, '', seen));

  const output = {};
  for (const [childKey, child] of Object.entries(value)) {
    output[childKey] = SENSITIVE_KEY.test(childKey)
      ? REDACTED
      : redactDiagnosticValue(child, childKey, seen);
  }
  return output;
}

module.exports = {
  REDACTED,
  redactDiagnosticValue,
  redactText,
  redactUrl,
};
