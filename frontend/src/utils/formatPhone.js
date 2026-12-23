/**
 * Formats a Bangladesh mobile number into the required standard format:
 *   +880 1[3-9]XXXXXXXX  (e.g. +880 1712345678)
 *
 * Accepts raw input like:
 *   01912334455  |  +8801912334455  |  +880 1912334455  |  8801912334455
 */
export function formatBDPhone(raw) {
  if (!raw) return "";

  let digits = String(raw).replace(/[^\d]/g, "");

  if (digits.startsWith("880")) {
    digits = digits.slice(3);
  } else if (digits.startsWith("88")) {
    digits = digits.slice(2);
  }

  if (digits.startsWith("0")) {
    digits = digits.slice(1);
  }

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
  if (!raw || !raw.trim()) return null;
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
