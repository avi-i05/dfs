export function normalizeEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function validateEmail(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function validatePassword(password) {
  return typeof password === "string" && password.length >= 12 && Buffer.byteLength(password, "utf8") <= 72;
}

export function validUuid(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
export function validateFolderName(value) {
  const name = typeof value === "string" ? value.trim() : "";
  return name.length >= 1 && name.length <= 80 && !/[\\/]/.test(name) ? name : null;
}
export function validateFileName(value) {
  const name = typeof value === "string" ? value.trim() : "";
  return name.length >= 1 && name.length <= 255 && !/[\\/]/.test(name) ? name : null;
}
