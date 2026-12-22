/**
 * Formats a Bangladesh mobile number into the required standard format:
 *   +880 1[3-9]XXXXXXXX  (e.g. +880 1712345678)
 *
 * Accepts raw input like:
 *   01912334455  |  +8801912334455  |  +880 1912334455  |  8801912334455
 */
export function formatBDPhone(raw) {
  if (!raw) return "";

  // Strip everything except digits
  let digits = String(raw).replace(/[^\d]/g, "");

  // Remove country code prefix if present (880 or 88)
  if (digits.startsWith("880")) {
    digits = digits.slice(3);
  } else if (digits.startsWith("88")) {
    digits = digits.slice(2);
  }

  // Remove leading 0 if present (017... -> 17...)
  if (digits.startsWith("0")) {
    digits = digits.slice(1);
  }

  // Must match 1[3-9]XXXXXXXX (10 digits starting with 1 and operator digit 3-9)
  if (!/^1[3-9]\d{8}$/.test(digits)) {
    return String(raw).trim();
  }

  return `+880 ${digits}`;
}

/**
 * Validates whether a contact number matches +880 1[3-9]XXXXXXXX
 */
export function isValidBDPhone(raw) {
  if (!raw) return false;
  return /^\+880\s1[3-9]\d{8}$/.test(String(raw).trim());
}

/**
 * Helper error message generator
 */
export function getPhoneValidationError(raw) {
  if (!raw || !raw.trim()) return null; // optional
  if (!isValidBDPhone(raw)) {
    return "Contact Number must be in the format +880 1[3-9]XXXXXXXX (e.g. +880 1712345678).";
  }
  return null;
}

/**
 * Strips all non-digit, non-plus characters while typing
 */
export function sanitisePhoneInput(value) {
  return value.replace(/[^\d+\s]/g, "");
}
