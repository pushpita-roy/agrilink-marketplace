function isMarketplaceChatPair(senderRole, recipientRole) {
  return (senderRole === "buyer" && recipientRole === "gardener") ||
    (senderRole === "gardener" && recipientRole === "buyer");
}

async function hasOrderRelationship(connection, firstUserId, secondUserId) {
  const [rows] = await connection.query(
    `SELECT order_id FROM orders
     WHERE (buyer_user_id = ? AND gardener_user_id = ?)
        OR (buyer_user_id = ? AND gardener_user_id = ?)
     LIMIT 1`,
    [firstUserId, secondUserId, secondUserId, firstUserId],
  );
  return rows.length > 0;
}

module.exports = { isMarketplaceChatPair, hasOrderRelationship };
