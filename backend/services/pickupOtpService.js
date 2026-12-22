const crypto = require("crypto");

function getEncryptionKey() {
  const secret =
    process.env.PICKUP_OTP_ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("PICKUP_OTP_ENCRYPTION_KEY or JWT_SECRET must be configured.");
  }
  return crypto.createHash("sha256").update(secret).digest();
}

function hashOtp(otp) {
  return crypto.createHmac("sha256", getEncryptionKey()).update(otp).digest("hex");
}

function createPickupOtp() {
  const otp = crypto.randomInt(100000, 1000000).toString();
  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), nonce);
  const ciphertext = Buffer.concat([cipher.update(otp, "utf8"), cipher.final()]);

  return {
    otp,
    hash: hashOtp(otp),
    ciphertext,
    nonce,
    authTag: cipher.getAuthTag(),
  };
}

function verifyPickupOtp(otp, expectedHash) {
  if (!/^\d{6}$/.test(String(otp || "")) || !expectedHash) return false;
  const supplied = Buffer.from(hashOtp(String(otp)), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}

function decryptPickupOtp(ciphertext, nonce, authTag) {
  if (!ciphertext || !nonce || !authTag) return null;
  const decipher = crypto.createDecipheriv("aes-256-gcm", getEncryptionKey(), nonce);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

module.exports = { createPickupOtp, verifyPickupOtp, decryptPickupOtp };