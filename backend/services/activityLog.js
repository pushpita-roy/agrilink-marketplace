async function writeActivityLog(executor, { actorUserId = null, action, entityType = null, entityId = null, details = {} }) {
  if (!action || String(action).length > 100) throw new Error("An activity action of 1 to 100 characters is required.");
  await executor.query(
    "INSERT INTO activity_logs (actor_user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)",
    [actorUserId, action, entityType, entityId, JSON.stringify(details)],
  );
}

module.exports = writeActivityLog;
