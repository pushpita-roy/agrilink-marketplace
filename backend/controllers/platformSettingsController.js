const db = require("../config/db");
const writeActivityLog = require("../services/activityLog");

const SETTING_RULES = {
  platform_commission_rate: {
    label: "Platform commission rate (%)",
    description: "Commission applied to completed self-pickup orders.",
    min: 0,
    max: 100,
    integer: false,
    step: "0.01",
  },
  max_negotiation_rounds: {
    label: "Maximum negotiation rounds",
    description: "Maximum buyer and gardener counter-offer rounds.",
    min: 1,
    max: 10,
    integer: true,
    step: "1",
  },
  offer_expiration_hours: {
    label: "Offer expiration (hours)",
    description: "Time before an unanswered offer expires.",
    min: 1,
    max: 720,
    integer: true,
    step: "1",
  },
  low_stock_threshold: {
    label: "Low stock threshold",
    description: "Available units at or below which stock is considered low.",
    min: 0,
    max: 100000,
    integer: true,
    step: "1",
  },
  pickup_otp_max_attempts: {
    label: "Pickup OTP maximum attempts",
    description: "Maximum incorrect OTP attempts allowed for a pickup.",
    min: 1,
    max: 20,
    integer: true,
    step: "1",
  },
  pickup_otp_expiration_minutes: {
    label: "Pickup OTP expiration (minutes)",
    description: "Time before a pickup OTP expires.",
    min: 1,
    max: 1440,
    integer: true,
    step: "1",
  },
};

const keys = Object.keys(SETTING_RULES);

function normalizeSettingValue(key, rawValue) {
  const rule = SETTING_RULES[key];
  if (typeof rawValue !== "string" && typeof rawValue !== "number") return null;
  const value = String(rawValue).trim();
  const pattern = rule.integer ? /^\d+$/ : /^(?:\d+)(?:\.\d{1,2})?$/;
  if (!pattern.test(value)) return null;
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue) || numericValue < rule.min || numericValue > rule.max) return null;
  return rule.integer ? String(numericValue) : numericValue.toFixed(2);
}

async function getPlatformSettings(req, res) {
  try {
    const placeholders = keys.map(() => "?").join(", ");
    const [rows] = await db.query(
      `SELECT setting_key, setting_value, description, updated_at
       FROM platform_settings WHERE setting_key IN (${placeholders}) ORDER BY setting_key`,
      keys,
    );
    const data = rows.map((row) => ({
      ...row,
      label: SETTING_RULES[row.setting_key].label,
      min: SETTING_RULES[row.setting_key].min,
      max: SETTING_RULES[row.setting_key].max,
      step: SETTING_RULES[row.setting_key].step,
    }));
    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("Get Platform Settings Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load platform settings." });
  }
}

async function updatePlatformSettings(req, res) {
  const requestedSettings = req.body?.settings;
  if (!requestedSettings || typeof requestedSettings !== "object" || Array.isArray(requestedSettings)) {
    return res.status(400).json({ success: false, message: "Provide a settings object." });
  }
  const entries = Object.entries(requestedSettings);
  if (entries.length === 0 || entries.length > keys.length) {
    return res.status(400).json({ success: false, message: "Provide one or more supported settings." });
  }

  const updates = [];
  for (const [key, rawValue] of entries) {
    if (!Object.hasOwn(SETTING_RULES, key)) {
      return res.status(400).json({ success: false, message: `Unsupported platform setting: ${key}.` });
    }
    const normalizedValue = normalizeSettingValue(key, rawValue);
    if (normalizedValue === null) {
      const rule = SETTING_RULES[key];
      return res.status(400).json({
        success: false,
        message: `${rule.label} must be between ${rule.min} and ${rule.max}${rule.integer ? " using a whole number" : " with at most two decimal places"}.`,
      });
    }
    updates.push({ key, value: normalizedValue });
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const updated = [];
    for (const { key, value } of updates) {
      const [rows] = await connection.query(
        "SELECT setting_value FROM platform_settings WHERE setting_key = ? FOR UPDATE",
        [key],
      );
      if (rows.length === 0) {
        await connection.rollback();
        return res.status(404).json({ success: false, message: `Platform setting ${key} is not configured.` });
      }
      const previousValue = rows[0].setting_value;
      await connection.query("UPDATE platform_settings SET setting_value = ? WHERE setting_key = ?", [value, key]);
      await writeActivityLog(connection, {
        actorUserId: req.user.userId,
        action: "platform_setting.updated",
        entityType: "platform_setting",
        details: { setting_key: key, previous_value: previousValue, setting_value: value },
      });
      updated.push({ setting_key: key, setting_value: value });
    }
    await connection.commit();
    return res.status(200).json({ success: true, data: updated });
  } catch (error) {
    await connection.rollback();
    console.error("Update Platform Settings Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not update platform settings." });
  } finally {
    connection.release();
  }
}

module.exports = { getPlatformSettings, updatePlatformSettings };
