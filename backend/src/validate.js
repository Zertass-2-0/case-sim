// Small checks of request data, shared by the routers. Each returns a clean value or throws 400.
const { HttpError } = require("./util");

function parseText(value, name, { min = 0, max }) {
  if (typeof value !== "string" || value.trim().length < min || value.trim().length > max)
    throw new HttpError(400, `${name} must be a string of ${min}-${max} characters`);
  return value.trim();
}

function parseUrl(value, name) {
  if (typeof value !== "string" || value.length > 1000) throw new HttpError(400, `${name} must be a URL string`);
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new HttpError(400, `${name} must be a valid URL`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new HttpError(400, `${name} must start with http:// or https://`);
  return value;
}

function parseWhole(value, name, { min, max }) {
  if (!Number.isInteger(value) || value < min || value > max) throw new HttpError(400, `${name} must be an integer ${min}-${max}`);
  return value;
}

// PATCH: the body must be an object with at least one field, and only fields that may be edited.
function checkPatchBody(body, editable) {
  if (body === null || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "Request body must be a JSON object");
  const keys = Object.keys(body);
  const unknown = keys.filter((k) => !editable.includes(k));
  if (unknown.length) throw new HttpError(400, `Unknown field(s): ${unknown.join(", ")}. Allowed: ${editable.join(", ")}`);
  if (keys.length === 0) throw new HttpError(400, `Send at least one of: ${editable.join(", ")}`);
  return body;
}

module.exports = { parseText, parseUrl, parseWhole, checkPatchBody };
