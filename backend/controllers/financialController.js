const db = require("../config/db");
const writeActivityLog = require("../services/activityLog");

const getUserId = (user) => Number(user.userId || user.user_id || user.id);
const settlementMethods = new Set(["bkash", "nagad", "cash"]);
const expenseCategories = new Set(["hosting", "maintenance", "marketing", "sms", "other"]);

function hasAtMostTwoDecimalPlaces(value) {
  return (typeof value === "string" || typeof value === "number") && /^\d+(?:\.\d{1,2})?$/.test(String(value).trim());
}

function dateString(date, endOfDay = false) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${endOfDay ? "23:59:59" : "00:00:00"}`;
}

function monthString(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function parseDate(value, endOfDay = false) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
}

function getDateRanges(range, startDate, endDate) {
  const now = new Date();
  let start;
  let end;
  let previousStart;
  let previousEnd;
  if (range === "today") {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
    previousStart = new Date(start.getTime() - 86400000);
    previousEnd = new Date(end.getTime() - 86400000);
  } else if (range === "this_month" || range === "last_month") {
    const offset = range === "last_month" ? -1 : 0;
    start = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    end = offset === 0 ? now : new Date(now.getFullYear(), now.getMonth() + offset + 1, 0, 23, 59, 59);
    previousStart = new Date(now.getFullYear(), now.getMonth() + offset - 1, 1);
    if (offset === 0) {
      const previousMonthLastDay = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
      previousEnd = new Date(now.getFullYear(), now.getMonth() - 1,
        Math.min(now.getDate(), previousMonthLastDay), 23, 59, 59);
    } else {
      previousEnd = new Date(start.getTime() - 1000);
    }
  } else if (range === "this_year" || range === "last_year") {
    const offset = range === "last_year" ? -1 : 0;
    start = new Date(now.getFullYear() + offset, 0, 1);
    end = offset === 0 ? now : new Date(now.getFullYear() + offset, 11, 31, 23, 59, 59);
    previousStart = new Date(now.getFullYear() + offset - 1, 0, 1);
    if (offset === 0) {
      const previousYearDay = Math.min(now.getDate(), new Date(now.getFullYear() - 1, now.getMonth() + 1, 0).getDate());
      previousEnd = new Date(now.getFullYear() - 1, now.getMonth(), previousYearDay, 23, 59, 59);
    } else {
      previousEnd = new Date(now.getFullYear() + offset - 1, 11, 31, 23, 59, 59);
    }
  } else if (range === "custom") {
    start = parseDate(startDate);
    end = parseDate(endDate, true);
    if (!start || !end || end < start || end.getTime() - start.getTime() > 366 * 86400000) return null;
    previousEnd = new Date(start.getTime() - 1000);
    previousStart = new Date(previousEnd.getTime() - (end.getTime() - start.getTime()));
  } else {
    const days = range === "7days" ? 7 : 30;
    end = now;
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1);
    previousEnd = new Date(start.getTime() - 1000);
    previousStart = new Date(previousEnd.getTime() - (days * 86400000 - 1000));
  }
  return {
    start: dateString(start),
    end: dateString(end, true),
    previousStart: dateString(previousStart),
    previousEnd: dateString(previousEnd, true),
  };
}

function percentChange(current, previous) {
  const currentValue = Number(current) || 0;
  const previousValue = Number(previous) || 0;
  if (previousValue === 0) return currentValue > 0 ? 100 : 0;
  return Number((((currentValue - previousValue) / previousValue) * 100).toFixed(1));
}

async function getPeriodStats(start, end) {
  const [[orders]] = await db.query(
    `SELECT SUM(CASE WHEN order_status IN ('completed', 'disputed') THEN 1 ELSE 0 END) AS completed_orders,
            COALESCE(SUM(subtotal), 0) AS gmv,
            COALESCE(SUM(platform_commission_amount), 0) AS commission_earned,
            COALESCE(SUM(gardener_earnings), 0) AS gardener_earnings
     FROM orders
     WHERE commission_calculated_at IS NOT NULL AND order_status <> 'refunded'
       AND completed_at BETWEEN ? AND ?`,
    [start, end],
  );
  return orders;
}

async function getAdminDashboard(req, res) {
  try {
    const range = String(req.query.range || "30days");
    const dates = getDateRanges(range, req.query.startDate, req.query.endDate);
    if (!dates) return res.status(400).json({ success: false, message: "Choose a valid date range of at most 366 days." });
    const bucket = ["daily", "monthly", "yearly"].includes(req.query.bucket) ? req.query.bucket : "daily";
    const periodExpression = bucket === "yearly"
      ? "YEAR(o.completed_at)"
      : bucket === "monthly"
        ? "DATE_FORMAT(o.completed_at, '%Y-%m')"
        : "DATE(o.completed_at)";
    const settlementPeriodExpression = bucket === "yearly"
      ? "YEAR(verified_at)"
      : bucket === "monthly"
        ? "DATE_FORMAT(verified_at, '%Y-%m')"
        : "DATE(verified_at)";
    const expensePeriodExpression = bucket === "yearly"
      ? "YEAR(expense_date)"
      : bucket === "monthly"
        ? "DATE_FORMAT(expense_date, '%Y-%m')"
        : "DATE_FORMAT(expense_date, '%Y-%m-%d')";

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = now;
    const previousMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const previousMonthLastDay = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
    const previousMonthEnd = new Date(now.getFullYear(), now.getMonth() - 1,
      Math.min(now.getDate(), previousMonthLastDay), 23, 59, 59);
    const yearStart = new Date(nowYear(), 0, 1);
    const yearEnd = now;
    const previousYearStart = new Date(nowYear() - 1, 0, 1);
    const previousYearDay = Math.min(now.getDate(), new Date(nowYear() - 1, now.getMonth() + 1, 0).getDate());
    const previousYearEnd = new Date(nowYear() - 1, now.getMonth(), previousYearDay, 23, 59, 59);

    const [current, previous, currentMonth, previousMonth, currentYear, previousYear] = await Promise.all([
      getPeriodStats(dates.start, dates.end),
      getPeriodStats(dates.previousStart, dates.previousEnd),
      getPeriodStats(dateString(monthStart), dateString(monthEnd, true)),
      getPeriodStats(dateString(previousMonthStart), dateString(previousMonthEnd, true)),
      getPeriodStats(dateString(yearStart), dateString(yearEnd, true)),
      getPeriodStats(dateString(previousYearStart), dateString(previousYearEnd, true)),
    ]);

    const [collectedRows] = await db.query(
      `SELECT COALESCE(SUM(amount), 0) AS amount FROM commission_settlements
       WHERE settlement_status = 'confirmed' AND verified_at BETWEEN ? AND ?`,
      [dates.start, dates.end],
    );
    const [previousCollectedRows] = await db.query(
      `SELECT COALESCE(SUM(amount), 0) AS amount FROM commission_settlements
       WHERE settlement_status = 'confirmed' AND verified_at BETWEEN ? AND ?`,
      [dates.previousStart, dates.previousEnd],
    );
    const [allTimeRows] = await db.query(
      `SELECT COALESCE(SUM(platform_commission_amount), 0) AS commission_earned
       FROM orders WHERE commission_calculated_at IS NOT NULL AND order_status <> 'refunded'`,
    );
    const [allTimeCollectedRows] = await db.query(
      `SELECT COALESCE(SUM(amount), 0) AS commission_collected
       FROM commission_settlements WHERE settlement_status = 'confirmed'`,
    );
    const [expenseRows] = await db.query(
      `SELECT COALESCE(SUM(amount), 0) AS amount FROM operating_expenses WHERE expense_date BETWEEN ? AND ?`,
      [dates.start.slice(0, 10), dates.end.slice(0, 10)],
    );
    const [cancelledRows] = await db.query(
      `SELECT COUNT(*) AS count FROM orders
       WHERE order_status IN ('cancelled', 'declined') AND updated_at BETWEEN ? AND ?`,
      [dates.start, dates.end],
    );

    const [orderTimeline] = await db.query(
      `SELECT ${periodExpression} AS period,
              COALESCE(SUM(o.subtotal), 0) AS gmv,
              COALESCE(SUM(o.platform_commission_amount), 0) AS commission_earned,
              COALESCE(SUM(o.gardener_earnings), 0) AS gardener_earnings,
              COUNT(*) AS orders_count
       FROM orders o
       WHERE o.commission_calculated_at IS NOT NULL AND o.order_status <> 'refunded'
         AND o.completed_at BETWEEN ? AND ?
       GROUP BY period ORDER BY period`,
      [dates.start, dates.end],
    );
    const [collectedTimeline] = await db.query(
      `SELECT ${settlementPeriodExpression} AS period, COALESCE(SUM(amount), 0) AS commission_collected
       FROM commission_settlements
       WHERE settlement_status = 'confirmed' AND verified_at BETWEEN ? AND ?
       GROUP BY period ORDER BY period`,
      [dates.start, dates.end],
    );
    const [expenseTimeline] = await db.query(
      `SELECT ${expensePeriodExpression} AS period, COALESCE(SUM(amount), 0) AS operating_expenses
       FROM operating_expenses WHERE expense_date BETWEEN ? AND ?
       GROUP BY period ORDER BY period`,
      [dates.start.slice(0, 10), dates.end.slice(0, 10)],
    );
    const [topProducts] = await db.query(
      `SELECT oi.product_name_snapshot AS product_name, SUM(oi.quantity) AS quantity_sold,
              SUM(oi.line_total) AS total_sales
       FROM order_items oi JOIN orders o ON o.order_id = oi.order_id
       WHERE o.commission_calculated_at IS NOT NULL AND o.order_status <> 'refunded'
         AND o.completed_at BETWEEN ? AND ?
       GROUP BY oi.product_name_snapshot ORDER BY total_sales DESC LIMIT 8`,
      [dates.start, dates.end],
    );
    const [topGardeners] = await db.query(
      `SELECT u.user_id, u.full_name, COUNT(o.order_id) AS completed_orders,
              COALESCE(SUM(o.subtotal), 0) AS gmv,
              COALESCE(SUM(o.gardener_earnings), 0) AS gardener_earnings
       FROM orders o JOIN users u ON u.user_id = o.gardener_user_id
       WHERE o.commission_calculated_at IS NOT NULL AND o.order_status <> 'refunded'
         AND o.completed_at BETWEEN ? AND ?
       GROUP BY u.user_id, u.full_name ORDER BY gmv DESC LIMIT 8`,
      [dates.start, dates.end],
    );
    const [outstandingGardeners] = await db.query(
      `SELECT u.user_id, u.full_name, COALESCE(earned.amount, 0) AS commission_earned,
              COALESCE(collected.amount, 0) AS commission_collected,
              GREATEST(COALESCE(earned.amount, 0) - COALESCE(collected.amount, 0), 0) AS outstanding_commission
       FROM users u
       JOIN (SELECT gardener_user_id, SUM(platform_commission_amount) AS amount
             FROM orders WHERE commission_calculated_at IS NOT NULL AND order_status <> 'refunded' GROUP BY gardener_user_id) earned
         ON earned.gardener_user_id = u.user_id
       LEFT JOIN (SELECT gardener_user_id, SUM(amount) AS amount FROM commission_settlements
                  WHERE settlement_status = 'confirmed' GROUP BY gardener_user_id) collected
         ON collected.gardener_user_id = u.user_id
       WHERE u.role = 'gardener' AND COALESCE(earned.amount, 0) > COALESCE(collected.amount, 0)
       ORDER BY outstanding_commission DESC LIMIT 10`,
    );
    const [yearRows] = await db.query(
      `SELECT YEAR(completed_at) AS sale_year, MONTH(completed_at) AS sale_month,
              COALESCE(SUM(subtotal), 0) AS gmv,
              COALESCE(SUM(platform_commission_amount), 0) AS commission_earned
       FROM orders
       WHERE commission_calculated_at IS NOT NULL AND order_status <> 'refunded'
         AND completed_at BETWEEN ? AND ?
       GROUP BY YEAR(completed_at), MONTH(completed_at)`,
      [dateString(previousYearStart), dateString(yearEnd, true)],
    );

    const timelineMap = new Map();
    for (const row of [...orderTimeline, ...collectedTimeline, ...expenseTimeline]) {
      const key = String(row.period instanceof Date
        ? `${row.period.getFullYear()}-${String(row.period.getMonth() + 1).padStart(2, "0")}-${String(row.period.getDate()).padStart(2, "0")}`
        : row.period);
      if (!timelineMap.has(key)) timelineMap.set(key, {
        period: key, gmv: 0, commission_earned: 0, commission_collected: 0,
        gardener_earnings: 0, orders_count: 0, operating_expenses: 0,
      });
      const target = timelineMap.get(key);
      for (const metric of ["gmv", "commission_earned", "commission_collected", "gardener_earnings", "orders_count", "operating_expenses"]) {
        if (row[metric] !== undefined) target[metric] = Number(row[metric]) || 0;
      }
    }
    const allTimeEarned = Number(allTimeRows[0]?.commission_earned) || 0;
    const allTimeCollected = Number(allTimeCollectedRows[0]?.commission_collected) || 0;
    const commissionEarned = Number(current.commission_earned) || 0;
    const commissionCollected = Number(collectedRows[0]?.amount) || 0;
    const operatingExpenses = Number(expenseRows[0]?.amount) || 0;
    const yearByMonth = new Map(yearRows.map((row) => [`${Number(row.sale_year)}-${Number(row.sale_month)}`, row]));
    const monthlyYearComparison = Array.from({ length: now.getMonth() + 1 }, (_, index) => {
      const monthNumber = index + 1;
      const currentRow = yearByMonth.get(`${now.getFullYear()}-${monthNumber}`) || {};
      const previousRow = yearByMonth.get(`${now.getFullYear() - 1}-${monthNumber}`) || {};
      const monthLabel = new Intl.DateTimeFormat("en", { month: "short" }).format(new Date(2000, index, 1));
      return {
        period: monthLabel,
        gmv_current: Number(currentRow.gmv) || 0,
        gmv_previous: Number(previousRow.gmv) || 0,
        commission_current: Number(currentRow.commission_earned) || 0,
        commission_previous: Number(previousRow.commission_earned) || 0,
      };
    });
    const summary = {
      totalSales: Number(current.gmv) || 0,
      commissionEarned,
      commissionCollected,
      outstandingCommission: Math.max(0, allTimeEarned - allTimeCollected),
      gardenerEarnings: Number(current.gardener_earnings) || 0,
      operatingExpenses,
      netPlatformResult: commissionEarned - operatingExpenses,
      completedOrders: Number(current.completed_orders) || 0,
      cancelledOrders: Number(cancelledRows[0]?.count) || 0,
      growth: {
        sales: percentChange(current.gmv, previous.gmv),
        commissionEarned: percentChange(current.commission_earned, previous.commission_earned),
        commissionCollected: percentChange(commissionCollected, Number(previousCollectedRows[0]?.amount) || 0),
        orders: percentChange(current.completed_orders, previous.completed_orders),
      },
      monthComparison: {
        current: { gmv: Number(currentMonth.gmv) || 0, commissionEarned: Number(currentMonth.commission_earned) || 0 },
        previous: { gmv: Number(previousMonth.gmv) || 0, commissionEarned: Number(previousMonth.commission_earned) || 0 },
      },
      yearComparison: {
        current: { gmv: Number(currentYear.gmv) || 0, commissionEarned: Number(currentYear.commission_earned) || 0 },
        previous: { gmv: Number(previousYear.gmv) || 0, commissionEarned: Number(previousYear.commission_earned) || 0 },
        growth: {
          sales: percentChange(currentYear.gmv, previousYear.gmv),
          commissionEarned: percentChange(currentYear.commission_earned, previousYear.commission_earned),
        },
      },
    };
    const data = {
      range,
      bucket,
      dates,
      summary,
      charts: {
        revenueTimeline: [...timelineMap.values()].sort((a, b) => a.period.localeCompare(b.period)),
        monthComparison: [
          { period: "Previous month", gmv: summary.monthComparison.previous.gmv, commission: summary.monthComparison.previous.commissionEarned },
          { period: "Current month", gmv: summary.monthComparison.current.gmv, commission: summary.monthComparison.current.commissionEarned },
        ],
        yearComparison: [
          { period: "Previous year", gmv: summary.yearComparison.previous.gmv, commission: summary.yearComparison.previous.commissionEarned },
          { period: "Current year", gmv: summary.yearComparison.current.gmv, commission: summary.yearComparison.current.commissionEarned },
        ],
        monthlyYearComparison,
        yearLabels: { current: now.getFullYear(), previous: now.getFullYear() - 1 },
        topProducts,
        topGardeners,
        outstandingGardeners,
      },
    };
    return res.status(200).json({ success: true, message: "Financial dashboard loaded.", data });
  } catch (error) {
    console.error("Financial Dashboard Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load the financial dashboard." });
  }
}

function nowYear() {
  return new Date().getFullYear();
}

async function getGardenerStatement(req, res) {
  try {
    const gardenerId = getUserId(req.user);
    const month = req.query.month || monthString();
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return res.status(400).json({ success: false, message: "Month must use YYYY-MM format." });
    }
    const [totals] = await db.query(
      `SELECT COUNT(*) AS completed_orders, COALESCE(SUM(total_amount), 0) AS total_sales,
              COALESCE(SUM(platform_commission_amount), 0) AS platform_fees,
              COALESCE(SUM(gardener_earnings), 0) AS net_earnings
       FROM orders WHERE gardener_user_id = ? AND commission_calculated_at IS NOT NULL AND order_status <> 'refunded'`,
      [gardenerId],
    );
    const [collections] = await db.query(
      `SELECT COALESCE(SUM(CASE WHEN settlement_status = 'confirmed' THEN amount ELSE 0 END), 0) AS paid_commission,
              COALESCE(SUM(CASE WHEN settlement_status = 'submitted' THEN amount ELSE 0 END), 0) AS pending_commission
       FROM commission_settlements WHERE gardener_user_id = ?`,
      [gardenerId],
    );
    const [monthlyHistory] = await db.query(
      `SELECT DATE_FORMAT(completed_at, '%Y-%m') AS month,
              COUNT(*) AS completed_orders, COALESCE(SUM(total_amount), 0) AS total_sales,
              COALESCE(SUM(platform_commission_amount), 0) AS platform_fees,
              COALESCE(SUM(gardener_earnings), 0) AS net_earnings
       FROM orders WHERE gardener_user_id = ? AND commission_calculated_at IS NOT NULL AND order_status <> 'refunded'
         AND completed_at >= DATE_SUB(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 11 MONTH)
       GROUP BY DATE_FORMAT(completed_at, '%Y-%m') ORDER BY month DESC`,
      [gardenerId],
    );
    const [settlements] = await db.query(
      `SELECT settlement_id, amount, payment_method, transaction_reference, notes,
              settlement_status, submitted_at, verified_at, rejection_reason
       FROM commission_settlements WHERE gardener_user_id = ? ORDER BY submitted_at DESC LIMIT 100`,
      [gardenerId],
    );
    const [selectedMonthRows] = await db.query(
      `SELECT COALESCE(SUM(platform_commission_amount), 0) AS platform_fees,
              COALESCE(SUM(total_amount), 0) AS total_sales,
              COALESCE(SUM(gardener_earnings), 0) AS net_earnings
       FROM orders WHERE gardener_user_id = ? AND commission_calculated_at IS NOT NULL AND order_status <> 'refunded'
         AND DATE_FORMAT(completed_at, '%Y-%m') = ?`,
      [gardenerId, month],
    );
    const totalEarned = Number(totals[0]?.platform_fees) || 0;
    const paidCommission = Number(collections[0]?.paid_commission) || 0;
    return res.status(200).json({
      success: true,
      message: "Gardener earnings statement loaded.",
      data: {
        ...totals[0],
        paid_commission: paidCommission,
        pending_commission: Number(collections[0]?.pending_commission) || 0,
        outstanding_commission: Math.max(0, totalEarned - paidCommission),
        selected_month: month,
        selected_month_summary: selectedMonthRows[0],
        monthly_history: monthlyHistory,
        settlements,
      },
    });
  } catch (error) {
    console.error("Gardener Financial Statement Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load your earnings statement." });
  }
}

async function submitSettlement(req, res) {
  const amountInput = req.body?.amount;
  const amount = Number(req.body?.amount);
  const paymentMethod = String(req.body?.payment_method || "").toLowerCase();
  const reference = typeof req.body?.transaction_reference === "string" ? req.body.transaction_reference.trim() : "";
  const notes = typeof req.body?.notes === "string" ? req.body.notes.trim() : "";
  if (!hasAtMostTwoDecimalPlaces(amountInput) || !Number.isFinite(amount) || amount <= 0 || amount > 99999999.99) {
    return res.status(400).json({ success: false, message: "Enter a positive settlement amount with at most two decimal places." });
  }
  if (!settlementMethods.has(paymentMethod)) return res.status(400).json({ success: false, message: "Choose bKash, Nagad or Cash." });
  if (!reference || reference.length > 100) return res.status(400).json({ success: false, message: "A unique transaction or cash receipt reference is required." });
  if (notes.length > 500) return res.status(400).json({ success: false, message: "Notes must be 500 characters or fewer." });

  const gardenerId = getUserId(req.user);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query("SELECT user_id FROM users WHERE user_id = ? AND role = 'gardener' FOR UPDATE", [gardenerId]);
    const [earnedRows] = await connection.query(
      "SELECT COALESCE(SUM(platform_commission_amount), 0) AS earned FROM orders WHERE gardener_user_id = ? AND commission_calculated_at IS NOT NULL AND order_status <> 'refunded'",
      [gardenerId],
    );
    const [reservedRows] = await connection.query(
      `SELECT COALESCE(SUM(amount), 0) AS reserved FROM commission_settlements
       WHERE gardener_user_id = ? AND settlement_status IN ('submitted', 'confirmed')`,
      [gardenerId],
    );
    const outstandingCents = Math.max(0,
      Math.round(Number(earnedRows[0]?.earned || 0) * 100) - Math.round(Number(reservedRows[0]?.reserved || 0) * 100),
    );
    if (Math.round(amount * 100) > outstandingCents) {
      await connection.rollback();
      return res.status(400).json({ success: false, message: `Settlement exceeds the available commission balance of BDT ${(outstandingCents / 100).toFixed(2)}.` });
    }
    const [insert] = await connection.query(
      `INSERT INTO commission_settlements
       (gardener_user_id, amount, payment_method, transaction_reference, notes, settlement_status)
       VALUES (?, ?, ?, ?, ?, 'submitted')`,
      [gardenerId, amount.toFixed(2), paymentMethod, reference, notes || null],
    );
    await connection.query(
      `INSERT INTO commission_settlement_history (settlement_id, changed_by_user_id, old_status, new_status, note)
       VALUES (?, ?, NULL, 'submitted', ?)`,
      [insert.insertId, gardenerId, "Gardener submitted a manual commission settlement."],
    );
    await connection.commit();
    return res.status(201).json({
      success: true,
      message: "Settlement submitted for admin verification.",
      data: { settlement_id: insert.insertId, amount: amount.toFixed(2), settlement_status: "submitted" },
    });
  } catch (error) {
    await connection.rollback();
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ success: false, message: "That payment reference has already been submitted." });
    }
    console.error("Commission Settlement Submission Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not submit the settlement." });
  } finally {
    connection.release();
  }
}

async function listSettlements(req, res) {
  try {
    const status = String(req.query.status || "all");
    if (!new Set(["all", "submitted", "confirmed", "rejected"]).has(status)) {
      return res.status(400).json({ success: false, message: "Invalid settlement status filter." });
    }
    const where = status === "all" ? "" : "WHERE cs.settlement_status = ?";
    const [rows] = await db.query(
      `SELECT cs.*, u.full_name AS gardener_name, u.email AS gardener_email
       FROM commission_settlements cs JOIN users u ON u.user_id = cs.gardener_user_id
       ${where} ORDER BY cs.submitted_at DESC LIMIT 300`,
      status === "all" ? [] : [status],
    );
    return res.status(200).json({ success: true, message: "Commission settlements loaded.", data: rows });
  } catch (error) {
    console.error("Commission Settlement List Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load commission settlements." });
  }
}

async function verifySettlement(req, res) {
  const settlementId = Number(req.params.settlementId);
  const status = req.body?.status;
  const reason = typeof req.body?.rejection_reason === "string" ? req.body.rejection_reason.trim() : "";
  if (!Number.isInteger(settlementId) || settlementId <= 0 || !["confirmed", "rejected"].includes(status)) {
    return res.status(400).json({ success: false, message: "Choose a valid settlement and verification status." });
  }
  if (status === "rejected" && !reason) return res.status(400).json({ success: false, message: "A reason is required when rejecting a settlement." });
  if (reason.length > 500) return res.status(400).json({ success: false, message: "The rejection reason must be 500 characters or fewer." });

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [initialRows] = await connection.query(
      "SELECT gardener_user_id FROM commission_settlements WHERE settlement_id = ?",
      [settlementId],
    );
    if (!initialRows.length) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Settlement not found." });
    }
    const gardenerId = Number(initialRows[0].gardener_user_id);
    await connection.query("SELECT user_id FROM users WHERE user_id = ? FOR UPDATE", [gardenerId]);
    const [settlements] = await connection.query(
      "SELECT * FROM commission_settlements WHERE settlement_id = ? FOR UPDATE",
      [settlementId],
    );
    const settlement = settlements[0];
    if (settlement.settlement_status !== "submitted") {
      await connection.rollback();
      return res.status(409).json({ success: false, message: "Only submitted settlements can be verified." });
    }
    if (status === "confirmed") {
      const [earnedRows] = await connection.query(
        "SELECT COALESCE(SUM(platform_commission_amount), 0) AS earned FROM orders WHERE gardener_user_id = ? AND commission_calculated_at IS NOT NULL AND order_status <> 'refunded'",
        [gardenerId],
      );
      const [collectedRows] = await connection.query(
        `SELECT COALESCE(SUM(amount), 0) AS collected FROM commission_settlements
         WHERE gardener_user_id = ? AND settlement_status = 'confirmed'`,
        [gardenerId],
      );
      const balanceCents = Math.max(0,
        Math.round(Number(earnedRows[0]?.earned || 0) * 100) - Math.round(Number(collectedRows[0]?.collected || 0) * 100),
      );
      if (Math.round(Number(settlement.amount) * 100) > balanceCents) {
        await connection.rollback();
        return res.status(409).json({ success: false, message: "This settlement exceeds the gardener's remaining commission balance." });
      }
    }
    await connection.query(
      `UPDATE commission_settlements
       SET settlement_status = ?, verified_at = NOW(), verified_by_user_id = ?, rejection_reason = ?
       WHERE settlement_id = ?`,
      [status, getUserId(req.user), status === "rejected" ? reason : null, settlementId],
    );
    await connection.query(
      `INSERT INTO commission_settlement_history
       (settlement_id, changed_by_user_id, old_status, new_status, note)
       VALUES (?, ?, 'submitted', ?, ?)`,
      [settlementId, getUserId(req.user), status, status === "rejected" ? reason : "Admin verified the commission settlement."],
    );
    await writeActivityLog(connection, {
      actorUserId: getUserId(req.user),
      action: `commission_settlement.${status}`,
      entityType: "commission_settlement",
      entityId: settlementId,
      details: { gardener_user_id: gardenerId, amount: settlement.amount, status },
    });
    await connection.commit();
    return res.status(200).json({ success: true, message: `Settlement ${status}.`, data: { settlement_id: settlementId, settlement_status: status } });
  } catch (error) {
    await connection.rollback();
    console.error("Commission Settlement Verification Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not verify the commission settlement." });
  } finally {
    connection.release();
  }
}

async function listExpenses(req, res) {
  try {
    const range = String(req.query.range || "30days");
    const dates = getDateRanges(range, req.query.startDate, req.query.endDate);
    if (!dates) return res.status(400).json({ success: false, message: "Choose a valid date range of at most 366 days." });
    const [rows] = await db.query(
      `SELECT e.expense_id, e.category, e.amount, e.description,
              DATE_FORMAT(e.expense_date, '%Y-%m-%d') AS expense_date,
              e.recorded_by_user_id, e.created_at, u.full_name AS recorded_by_name
       FROM operating_expenses e
       JOIN users u ON u.user_id = e.recorded_by_user_id
       WHERE e.expense_date BETWEEN ? AND ? ORDER BY e.expense_date DESC, e.expense_id DESC LIMIT 300`,
      [dates.start.slice(0, 10), dates.end.slice(0, 10)],
    );
    return res.status(200).json({ success: true, message: "Operating expenses loaded.", data: rows });
  } catch (error) {
    console.error("Operating Expense List Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not load operating expenses." });
  }
}

async function createExpense(req, res) {
  const category = String(req.body?.category || "").toLowerCase();
  const amountInput = req.body?.amount;
  const amount = Number(req.body?.amount);
  const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
  const expenseDate = req.body?.expense_date;
  if (!expenseCategories.has(category)) return res.status(400).json({ success: false, message: "Choose a supported operating expense category." });
  if (!hasAtMostTwoDecimalPlaces(amountInput) || !Number.isFinite(amount) || amount <= 0 || amount > 99999999.99) {
    return res.status(400).json({ success: false, message: "Enter a positive expense amount with at most two decimal places." });
  }
  if (!description || description.length > 500) return res.status(400).json({ success: false, message: "Expense description is required and must be 500 characters or fewer." });
  if (!parseDate(expenseDate)) return res.status(400).json({ success: false, message: "Expense date must use YYYY-MM-DD format." });
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [result] = await connection.query(
      `INSERT INTO operating_expenses (category, amount, description, expense_date, recorded_by_user_id)
       VALUES (?, ?, ?, ?, ?)`,
      [category, amount.toFixed(2), description, expenseDate, getUserId(req.user)],
    );
    await writeActivityLog(connection, {
      actorUserId: getUserId(req.user),
      action: "operating_expense.recorded",
      entityType: "operating_expense",
      entityId: result.insertId,
      details: { category, amount: amount.toFixed(2), expense_date: expenseDate },
    });
    await connection.commit();
    return res.status(201).json({
      success: true,
      message: "Operating expense recorded.",
      data: { expense_id: result.insertId, category, amount: amount.toFixed(2), description, expense_date: expenseDate },
    });
  } catch (error) {
    await connection.rollback();
    console.error("Operating Expense Create Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not record the operating expense." });
  } finally {
    connection.release();
  }
}

async function exportDashboardCsv(req, res) {
  try {
    const range = String(req.query.range || "30days");
    const dates = getDateRanges(range, req.query.startDate, req.query.endDate);
    if (!dates) return res.status(400).json({ success: false, message: "Choose a valid date range of at most 366 days." });
    const [rows] = await db.query(
      `SELECT * FROM (
         SELECT 'completed_order' AS entry_type, o.completed_at AS entry_date, o.order_number AS reference,
                o.total_amount AS gmv, o.platform_commission_amount AS commission_earned,
                0 AS commission_collected, 0 AS operating_expense
         FROM orders o WHERE o.commission_calculated_at IS NOT NULL AND o.order_status <> 'refunded'
           AND o.completed_at BETWEEN ? AND ?
         UNION ALL
         SELECT 'commission_settlement', cs.verified_at, cs.transaction_reference,
                0, 0, cs.amount, 0 FROM commission_settlements cs
         WHERE cs.settlement_status = 'confirmed' AND cs.verified_at BETWEEN ? AND ?
         UNION ALL
         SELECT CONCAT('expense_', e.category), e.expense_date, e.description,
                0, 0, 0, e.amount FROM operating_expenses e
         WHERE e.expense_date BETWEEN ? AND ?
       ) ledger ORDER BY entry_date DESC`,
      [dates.start, dates.end, dates.start, dates.end, dates.start.slice(0, 10), dates.end.slice(0, 10)],
    );
    const escapeCsv = (value) => {
      const text = String(value ?? "");
      const safeText = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
      return `"${safeText.replace(/"/g, '""')}"`;
    };
    const lines = ["Type,Date,Reference,GMV (BDT),Commission Earned (BDT),Commission Collected (BDT),Operating Expense (BDT)"];
    for (const row of rows) {
      lines.push([
        row.entry_type, row.entry_date instanceof Date ? row.entry_date.toISOString() : row.entry_date,
        row.reference, row.gmv, row.commission_earned, row.commission_collected, row.operating_expense,
      ].map(escapeCsv).join(","));
    }
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    const filenameRange = range.replace(/[^a-z0-9_-]/gi, "").slice(0, 40) || "custom";
    res.setHeader("Content-Disposition", `attachment; filename=agrilink_financials_${filenameRange}.csv`);
    return res.status(200).send(lines.join("\r\n"));
  } catch (error) {
    console.error("Financial CSV Export Error:", error.message);
    return res.status(500).json({ success: false, message: "Could not export financial data." });
  }
}

module.exports = {
  getAdminDashboard,
  getGardenerStatement,
  submitSettlement,
  listSettlements,
  verifySettlement,
  listExpenses,
  createExpense,
  exportDashboardCsv,
};
