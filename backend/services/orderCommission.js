function calculateOrderCommission(totalAmount, commissionRate) {
  const amount = Number(totalAmount);
  const rate = Number(commissionRate);
  if (!Number.isFinite(amount) || amount < 0 || !Number.isFinite(rate) || rate < 0 || rate > 100) {
    throw new RangeError("Order amount and commission rate must be within their supported ranges.");
  }
  const amountCents = Math.round(amount * 100);
  const rateBasisPoints = Math.round(rate * 100);
  const commissionCents = Math.round((amountCents * rateBasisPoints) / 10000);
  return {
    commissionAmount: commissionCents / 100,
    gardenerEarnings: (amountCents - commissionCents) / 100,
  };
}

module.exports = calculateOrderCommission;
