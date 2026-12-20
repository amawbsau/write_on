'use strict';

// What the routes share: an error with an HTTP status, a JSON body reader with a size limit and its
// fields, who the client is (for rate limits), the signed-in person, the rate-limit check and a query
// parameter. A body holds only the fields its route reads: one it doesn't know is refused, never
// ignored (stream #186, the owner's decision Q2), so a misspelt field is a 400, not a silent no-op.

/** An error the client may see: its status and a short code, never the details. */
class HttpError extends Error {
  constructor(status, code, retryAfter) {
    super(code);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

function contentTypeIsJson(req) {
  var type = req.headers['content-type'];
  return type === undefined || /^application\/json\s*(;|$)/i.test(type);
}

function parseObject(text) {
  if (text === '') return {};
  var value;
  try { value = JSON.parse(text); } catch (err) { throw new HttpError(400, 'bad_json'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'bad_json');
  return value;
}

/** The request's JSON object body, at most `limit` bytes. */
async function readJson(req, limit) {
  if (!contentTypeIsJson(req)) throw new HttpError(415, 'json_only');
  if (Number(req.headers['content-length']) > limit) throw new HttpError(413, 'too_large');
  var chunks = [];
  var size = 0;
  for await (var chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'too_large');
    chunks.push(chunk);
  }
  return parseObject(Buffer.concat(chunks).toString('utf8'));
}

/** A plain object: not null, not a list. */
function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function has(list, name) {
  return (list || []).indexOf(name) !== -1;
}

/** Whether `value` is an object with only `spec.required` and `spec.optional` fields, every required one present. */
function hasFields(value, spec) {
  if (!isObject(value)) return false;
  var names = Object.keys(value);
  return names.every(function (name) { return has(spec.required, name) || has(spec.optional, name); }) &&
    (spec.required || []).every(function (name) { return names.indexOf(name) !== -1; });
}

/** `body` when it holds only the fields `spec` names and every required one; else 400 `code`, the route's own. */
function fields(body, spec, code) {
  if (!hasFields(body, spec)) throw new HttpError(400, code);
  return body;
}

/** The client's address: the socket's, or behind a trusted proxy the address it forwarded. */
function clientAddress(req, trustProxy) {
  var forwarded = trustProxy ? String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() : '';
  return forwarded || req.socket.remoteAddress || 'unknown';
}

/** The signed-in person (the user row), or 401 not_signed_in. */
function signedIn(sessions, req) {
  var user = sessions.user(req);
  if (!user) throw new HttpError(401, 'not_signed_in');
  return user;
}

/** Counts one use against `key` (a person's id, or a client's address); 429 with Retry-After when over. */
function limited(limiter, key) {
  var wait = limiter.take(key);
  if (wait) throw new HttpError(429, 'too_many_requests', wait);
}

/** One query parameter of the request's URL, null when absent. */
function query(req, name) {
  return new URL(req.url, 'http://x').searchParams.get(name);
}

module.exports = {
  HttpError: HttpError, readJson: readJson, isObject: isObject, hasFields: hasFields, fields: fields,
  clientAddress: clientAddress, signedIn: signedIn, limited: limited, query: query
};
