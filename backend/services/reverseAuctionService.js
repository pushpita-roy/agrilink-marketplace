const db = require("../config/db");

// Reverse auctions are self-contained so the marketplace can run them without an
// admin approval step. The existing negotiations table is used only after a
// winner is selected, which keeps the current checkout and commission rules.
async function ensureReverseAuctionTables() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS reverse_auctions (
      auction_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      buyer_user_id INT UNSIGNED NOT NULL,
      target_price DECIMAL(10,2) NOT NULL,
      requested_quantity DECIMAL(8,2) NOT NULL,
      duration_minutes SMALLINT UNSIGNED NOT NULL,
      starts_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      ends_at DATETIME NOT NULL,
      status ENUM('active','won','expired','cancelled','converted') NOT NULL DEFAULT 'active',
      winner_bid_id BIGINT UNSIGNED NULL,
      converted_negotiation_id INT UNSIGNED NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (auction_id),
      KEY idx_reverse_auctions_buyer (buyer_user_id, status, created_at),
      KEY idx_reverse_auctions_expiration (status, ends_at),
      CONSTRAINT fk_reverse_auction_buyer FOREIGN KEY (buyer_user_id) REFERENCES users(user_id) ON DELETE CASCADE ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS reverse_auction_sellers (
      auction_id INT UNSIGNED NOT NULL,
      product_id INT UNSIGNED NOT NULL,
      gardener_user_id INT UNSIGNED NOT NULL,
      listing_price DECIMAL(10,2) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (auction_id, product_id),
      KEY idx_reverse_sellers_gardener (gardener_user_id, auction_id),
      CONSTRAINT fk_reverse_sellers_auction FOREIGN KEY (auction_id) REFERENCES reverse_auctions(auction_id) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT fk_reverse_sellers_product FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT fk_reverse_sellers_gardener FOREIGN KEY (gardener_user_id) REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS reverse_auction_bids (
      bid_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      auction_id INT UNSIGNED NOT NULL,
      product_id INT UNSIGNED NOT NULL,
      gardener_user_id INT UNSIGNED NOT NULL,
      bid_price DECIMAL(10,2) NOT NULL,
      requested_quantity DECIMAL(8,2) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (bid_id),
      KEY idx_reverse_bids_auction (auction_id, bid_price, created_at),
      KEY idx_reverse_bids_gardener (gardener_user_id, created_at),
      CONSTRAINT fk_reverse_bids_auction FOREIGN KEY (auction_id) REFERENCES reverse_auctions(auction_id) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT fk_reverse_bids_product FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT fk_reverse_bids_gardener FOREIGN KEY (gardener_user_id) REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

module.exports = { ensureReverseAuctionTables };
