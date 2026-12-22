const db = require("../config/db");

class ProductModel {
  static async createProduct(data) {
    const {
      gardener_user_id,
      product_name,
      category,
      description,
      price,
      quantity_available,
      unit,
      freshness_note,
      image_url,
    } = data;

    const query = `
      INSERT INTO products 
      (gardener_user_id, product_name, category, description, price, quantity_available, unit, freshness_note, availability) 
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'available')
    `;

    const [result] = await db.query(query, [
      gardener_user_id,
      product_name,
      category,
      description || "",
      price,
      quantity_available,
      unit || "kg",
      freshness_note || "আজ সকালে তোলা",
    ]);

    const productId = result.insertId;

    if (image_url) {
      await db.query(
        "INSERT INTO product_images (product_id, image_path, is_primary) VALUES (?, ?, 1)",
        [productId, image_url],
      );
    }

    return productId;
  }
}

module.exports = ProductModel;
