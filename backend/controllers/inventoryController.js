const db = require("../config/db");
const { broadcast, emitToUser } = require("../services/socketService");

const getUserId = (user) => user.userId || user.user_id || user.id;
const getLowStockThreshold = async (executor = db) => {
  const [settings] = await executor.query(
    "SELECT setting_value FROM platform_settings WHERE setting_key = 'low_stock_threshold'",
  );
  const threshold = Number(settings[0]?.setting_value);
  return Number.isFinite(threshold) && threshold >= 0 ? threshold : 3;
};

// 1. Get complete inventory for the logged-in gardener
const getGardenerInventory = async (req, res) => {
  try {
    const gardenerId = getUserId(req.user);
    if (req.user.role !== "gardener" && req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Only gardeners can access this inventory dashboard." });
    }

    const targetGardenerId = req.user.role === "admin" && req.query.gardener_id ? req.query.gardener_id : gardenerId;

    const [products] = await db.query(
      `SELECT
         p.*,
         (SELECT image_path FROM product_images WHERE product_id = p.product_id LIMIT 1) as image_url,
         (SELECT COUNT(*) FROM inventory_logs WHERE product_id = p.product_id) as total_adjustments
       FROM products p
       WHERE p.gardener_user_id = ? AND p.deleted_at IS NULL
       ORDER BY p.created_at DESC`,
      [targetGardenerId]
    );

    // Calculate inventory stats
    const totalListings = products.length;
    const activeListings = products.filter(p => p.availability === "available").length;
    const lowStockThreshold = await getLowStockThreshold();
    const lowStockListings = products.filter(
      (p) => Number(p.quantity_available) - Number(p.quantity_reserved) > 0 &&
        Number(p.quantity_available) - Number(p.quantity_reserved) <= lowStockThreshold,
    ).length;
    const outOfStockListings = products.filter(
      (p) => Number(p.quantity_available) <= Number(p.quantity_reserved) ||
        p.availability === "unavailable",
    ).length;

    return res.status(200).json({
      success: true,
      stats: {
        totalListings,
        activeListings,
        lowStockListings,
        outOfStockListings,
      },
      products,
    });
  } catch (error) {
    console.error("Get Gardener Inventory Error:", error);
    return res.status(500).json({ success: false, message: "Could not fetch gardener inventory." });
  }
};

const getAdminInventory = async (req, res) => {
  try {
    const [products] = await db.query(
      `SELECT p.product_id, p.product_name, p.category, p.price, p.unit, p.quantity_available,
              p.quantity_reserved, p.availability, p.gardener_user_id, u.full_name AS gardener_name,
              (SELECT COUNT(*) FROM inventory_logs il WHERE il.product_id = p.product_id) AS total_adjustments
       FROM products p JOIN users u ON u.user_id = p.gardener_user_id
       WHERE p.deleted_at IS NULL ORDER BY p.updated_at DESC`,
    );
    const [logs] = await db.query(
      `SELECT il.log_id, il.product_id, p.product_name, il.gardener_user_id, gardener.full_name AS gardener_name,
              il.changed_by_user_id, actor.full_name AS changed_by_name, il.quantity_before, il.quantity_after,
              il.quantity_delta, il.change_type, il.reason, il.created_at
       FROM inventory_logs il JOIN products p ON p.product_id = il.product_id
       JOIN users gardener ON gardener.user_id = il.gardener_user_id
       LEFT JOIN users actor ON actor.user_id = il.changed_by_user_id
       ORDER BY il.created_at DESC LIMIT 100`,
    );
    const lowStockThreshold = await getLowStockThreshold();
    const stats = {
      totalListings: products.length,
      lowStockListings: products.filter((product) => {
        const available = Number(product.quantity_available) - Number(product.quantity_reserved);
        return available > 0 && available <= lowStockThreshold;
      }).length,
      outOfStockListings: products.filter((product) =>
        Number(product.quantity_available) <= Number(product.quantity_reserved) || product.availability === "unavailable",
      ).length,
    };
    return res.status(200).json({ success: true, stats, products, logs });
  } catch (error) {
    console.error("Get Admin Inventory Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load platform inventory." });
  }
};

// 2. Adjust stock (Stock-in, Stock-out, Adjustment, Restocking)
const adjustStock = async (req, res) => {
  let connection;
  try {
    const userId = getUserId(req.user);
    const { product_id, change_type, amount, reason } = req.body;

    const numProductId = Number(product_id);
    const numAmount = parseFloat(amount);

    if (!Number.isInteger(numProductId) || numProductId <= 0 ||
        !Number.isFinite(numAmount) || numAmount <= 0) {
      return res.status(400).json({ success: false, message: "Valid product ID and positive amount are required." });
    }

    if (!["stock_in", "stock_out", "adjustment", "restock"].includes(change_type)) {
      return res.status(400).json({ success: false, message: "Invalid change type. Must be stock_in, stock_out, adjustment, or restock." });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();

    const [products] = await connection.query(
      "SELECT * FROM products WHERE product_id = ? FOR UPDATE",
      [numProductId]
    );

    if (products.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Product not found." });
    }

    const product = products[0];

    // Authorization check
    if (product.gardener_user_id !== userId && req.user.role !== "admin") {
      await connection.rollback();
      return res.status(403).json({ success: false, message: "Unauthorized to adjust this product's inventory." });
    }

    const prevQty = Number(product.quantity_available) || 0;
    const reservedQty = Number(product.quantity_reserved) || 0;
    let newQty = prevQty;
    let changeAmount = numAmount;

    if (change_type === "stock_in" || change_type === "restock") {
      newQty = prevQty + numAmount;
      changeAmount = numAmount;
    } else if (change_type === "stock_out") {
      if (numAmount > prevQty - reservedQty) {
        await connection.rollback();
        return res.status(400).json({ success: false, message: `Cannot stock-out more than unreserved stock (${Math.max(0, prevQty - reservedQty)} ${product.unit}).` });
      }
      newQty = prevQty - numAmount;
      changeAmount = -numAmount;
    } else if (change_type === "adjustment") {
      // Direct set to amount
      newQty = numAmount;
      changeAmount = newQty - prevQty;
    }
    if (newQty < reservedQty) {
      await connection.rollback();
      return res.status(400).json({ success: false, message: "Stock cannot be adjusted below the quantity reserved for open orders." });
    }

    // Determine availability status
    let updatedAvailability = product.availability;
    if (newQty <= reservedQty) {
      updatedAvailability = "unavailable";
    } else if (product.availability === "unavailable") {
      updatedAvailability = "available";
    }

    // Update product record
    await connection.query(
      "UPDATE products SET quantity_available = ?, availability = ? WHERE product_id = ?",
      [newQty, updatedAvailability, numProductId]
    );

    // Record inventory audit log
    await connection.query(
      `INSERT INTO inventory_logs
       (product_id, gardener_user_id, changed_by_user_id, quantity_before, quantity_after,
        quantity_delta, reserved_before, reserved_after, change_type, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        numProductId,
        product.gardener_user_id,
        userId,
        prevQty,
        newQty,
        changeAmount,
        reservedQty,
        reservedQty,
        change_type === "restock" ? "stock_in" : change_type,
        reason || `Manual ${change_type} by user`,
      ]
    );

    const lowStockThreshold = await getLowStockThreshold(connection);
    await connection.commit();

    // Socket.IO notifications
    broadcast("inventory:changed", {
      product_id: numProductId,
      quantity_available: newQty,
      availability: updatedAvailability,
    });

    const remainingStock = newQty - reservedQty;
    if (remainingStock > 0 && remainingStock <= lowStockThreshold) {
      emitToUser(product.gardener_user_id, "notification:new", {
        title: "Low stock alert",
        message: `${product.product_name} is running low (${remainingStock} ${product.unit} remaining).`,
        notification_type: "stock",
        product_id: numProductId,
      });
    } else if (remainingStock <= 0) {
      emitToUser(product.gardener_user_id, "notification:new", {
        title: "Sold out alert",
        message: `${product.product_name} is now completely out of stock.`,
        notification_type: "stock",
        product_id: numProductId,
      });
    }

    return res.status(200).json({
      success: true,
      message: `Stock successfully updated to ${newQty} ${product.unit}.`,
      data: {
        product_id: numProductId,
        previous_quantity: prevQty,
        new_quantity: newQty,
        availability: updatedAvailability,
      },
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("Adjust Stock Error:", error);
    return res.status(500).json({ success: false, message: "Failed to adjust stock." });
  } finally {
    if (connection) connection.release();
  }
};

// 3. Pause or Resume Product Listing
const toggleListingStatus = async (req, res) => {
  try {
    const userId = getUserId(req.user);
    const { productId } = req.params;
    const { action } = req.body; // 'pause' or 'resume'

    const [products] = await db.query(
      "SELECT * FROM products WHERE product_id = ?",
      [productId]
    );

    if (products.length === 0) {
      return res.status(404).json({ success: false, message: "Listing not found." });
    }

    const product = products[0];
    if (product.gardener_user_id !== userId && req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Unauthorized." });
    }

    if (!["pause", "resume"].includes(action)) {
      return res.status(400).json({ success: false, message: "Action must be 'pause' or 'resume'." });
    }

    let newAvailability = "available";
    let newHarvestAvail = product.harvest_availability || "available_now";

    if (action === "pause") {
      newAvailability = "paused";
      newHarvestAvail = "temporarily_unavailable";
    } else {
      const availableStock = Number(product.quantity_available) - Number(product.quantity_reserved);
      newAvailability = availableStock > 0 ? "available" : "unavailable";
      newHarvestAvail = availableStock > 0 ? "available_now" : "out_of_stock";
    }

    await db.query(
      "UPDATE products SET availability = ?, harvest_availability = ? WHERE product_id = ?",
      [newAvailability, newHarvestAvail, productId]
    );

    broadcast("product:status_changed", {
      product_id: Number(productId),
      availability: newAvailability,
      harvest_availability: newHarvestAvail,
    });

    return res.status(200).json({
      success: true,
      message: `Listing successfully ${action === "pause" ? "paused" : "resumed"}.`,
      availability: newAvailability,
      harvest_availability: newHarvestAvail,
    });
  } catch (error) {
    console.error("Toggle Listing Status Error:", error);
    return res.status(500).json({ success: false, message: "Could not update listing status." });
  }
};

// 4. Get Inventory Logs (Audit trail)
const getInventoryLogs = async (req, res) => {
  try {
    const userId = getUserId(req.user);
    const { productId } = req.params;

    // Check ownership
    const [products] = await db.query(
      "SELECT * FROM products WHERE product_id = ?",
      [productId]
    );

    if (products.length === 0) {
      return res.status(404).json({ success: false, message: "Product not found." });
    }

    if (products[0].gardener_user_id !== userId && req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Unauthorized." });
    }

    const [logs] = await db.query(
      `SELECT il.*, u.full_name as changed_by_name, u.role as changed_by_role
       FROM inventory_logs il
       LEFT JOIN users u ON il.changed_by_user_id = u.user_id
       WHERE il.product_id = ?
       ORDER BY il.created_at DESC`,
      [productId]
    );

    return res.status(200).json({
      success: true,
      product: products[0],
      logs,
    });
  } catch (error) {
    console.error("Get Inventory Logs Error:", error);
    return res.status(500).json({ success: false, message: "Could not fetch inventory logs." });
  }
};

module.exports = {
  getGardenerInventory,
  getAdminInventory,
  adjustStock,
  toggleListingStatus,
  getInventoryLogs,
};
