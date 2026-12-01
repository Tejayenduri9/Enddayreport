// Converts between plain JS values and the Firestore REST API's typed values
// ({ stringValue }, { integerValue }, { mapValue: { fields } }, ...).

export function fromValue(v) {
  if (!v || typeof v !== "object") return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(fromValue);
  if ("mapValue" in v) return fromFields(v.mapValue.fields);
  return null;
}

export const fromFields = (fields = {}) =>
  Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, fromValue(v)]));

export function toValue(x) {
  if (x === null || x === undefined) return { nullValue: null };
  if (x instanceof Date) return { timestampValue: x.toISOString() };
  if (Array.isArray(x)) return { arrayValue: { values: x.map(toValue) } };
  switch (typeof x) {
    case "string": return { stringValue: x };
    case "boolean": return { booleanValue: x };
    case "number": return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
    case "object": return { mapValue: { fields: toFields(x) } };
    default: return { nullValue: null };
  }
}

export const toFields = (obj) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined).map(([k, v]) => [k, toValue(v)]));
