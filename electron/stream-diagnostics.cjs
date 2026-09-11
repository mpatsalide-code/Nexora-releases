const MEDIA_TYPES = new Set(['VALID_HLS', 'VALID_MPEG_TS', 'VALID_VIDEO', 'VALID_OCTET_STREAM_MEDIA']);

function classifyMediaSignature(buffer, contentType = '') {
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || '');
  const text = bytes.toString('utf8', 0, Math.min(bytes.length, 4096)).trimStart();
  const type = String(contentType || '').toLowerCase().split(';')[0].trim();
  if (/^#extm3u/i.test(text)) return 'VALID_HLS';
  if (bytes.length >= 188 && bytes[0] === 0x47 && (bytes[188] === 0x47 || bytes.length < 376)) return 'VALID_MPEG_TS';
  if (bytes.length >= 12 && bytes.toString('ascii', 4, 8) === 'ftyp') return 'VALID_VIDEO';
  if (bytes.length >= 4 && bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return 'VALID_VIDEO';
  if (/html|<!doctype/i.test(text)) return 'HTML_RESPONSE';
  if (/^\s*(\{|\[)/.test(text) && /(?:error|message|auth|status)/i.test(text)) return 'JSON_PROVIDER_ERROR';
  if (/mpegurl|m3u8/.test(type)) return 'VALID_HLS';
  if (/video\//.test(type)) return 'VALID_VIDEO';
  if (/octet-stream/.test(type) && bytes.length > 0) return 'VALID_OCTET_STREAM_MEDIA';
  return 'INVALID_MEDIA';
}

function classifyHttp(status, contentType, sample) {
  const code = Number(status) || 0;
  if (code === 401) return 'HTTP_401';
  if (code === 403) return 'HTTP_403';
  if (code === 404) return 'HTTP_404';
  if (code === 410) return 'HTTP_410';
  if (code === 458) return 'HTTP_458';
  if (code >= 500) return 'HTTP_5XX';
  if (code < 200 || code >= 300) return `HTTP_${code || 'ERROR'}`;
  return classifyMediaSignature(sample, contentType);
}

module.exports = { MEDIA_TYPES, classifyMediaSignature, classifyHttp };
