const db = require("../config/db");

const UserModel = {
  findByEmail: async (email) => {
    const [rows] = await db.query("SELECT * FROM users WHERE email = ?", [
      email,
    ]);
    return rows[0];
  },

  createUser: async (fullName, email, passwordHash, role) => {
    const [result] = await db.query(
      "INSERT INTO users (full_name, email, password_hash, role) VALUES (?, ?, ?, ?)",
      [fullName, email, passwordHash, role],
    );
    return result.insertId;
  },

  createProfile: async (userId, role) => {
    if (role === "buyer") {
      await db.query("INSERT INTO buyer_profiles (user_id) VALUES (?)", [
        userId,
      ]);
      await db.query("INSERT INTO carts (buyer_user_id) VALUES (?)", [userId]);
    } else if (role === "gardener") {
      await db.query("INSERT INTO gardener_profiles (user_id) VALUES (?)", [
        userId,
      ]);
    }
  },
};

module.exports = UserModel;
