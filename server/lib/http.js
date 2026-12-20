'use strict';

// What the routes share: an error with an HTTP status, a JSON body reader with a size limit,
// who the client is (for rate limits), the signed-in person, the rate-limit check and a query parameter.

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
  HttpError: HttpError, readJson: readJson, clientAddress: clientAddress,
  signedIn: signedIn, limited: limited, query: query
};
