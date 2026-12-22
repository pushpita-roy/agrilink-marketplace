const db = require("../config/db");

// Helper to calculate date windows
function getDateRanges(filter, customStart, customEnd) {
  const now = new Date();
  let currentStart, currentEnd, prevStart, prevEnd;

  switch (filter) {
    case "today": {
      currentStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
      currentEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
      prevStart = new Date(currentStart);
      prevStart.setDate(prevStart.getDate() - 1);
      prevEnd = new Date(currentEnd);
      prevEnd.setDate(prevEnd.getDate() - 1);
      break;
    }
    case "yesterday": {
      currentStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 0, 0, 0);
      currentEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 59);
      prevStart = new Date(currentStart);
      prevStart.setDate(prevStart.getDate() - 1);
      prevEnd = new Date(currentEnd);
      prevEnd.setDate(prevEnd.getDate() - 1);
      break;
    }
    case "7days": {
      currentEnd = new Date(now);
      currentStart = new Date(now);
      currentStart.setDate(currentStart.getDate() - 7);
      prevEnd = new Date(currentStart);
      prevStart = new Date(prevEnd);
      prevStart.setDate(prevStart.getDate() - 7);
      break;
    }
    case "30days": {
      currentEnd = new Date(now);
      currentStart = new Date(now);
      currentStart.setDate(currentStart.getDate() - 30);
      prevEnd = new Date(currentStart);
      prevStart = new Date(prevEnd);
      prevStart.setDate(prevStart.getDate() - 30);
      break;
    }
    case "this_month": {
      currentStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
      currentEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
      prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0);
      prevEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);
      break;
    }
    case "last_month": {
      currentStart = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0);
      currentEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);
      prevStart = new Date(now.getFullYear(), now.getMonth() - 2, 1, 0, 0, 0);
      prevEnd = new Date(now.getFullYear(), now.getMonth() - 1, 0, 23, 59, 59);
      break;
    }
    case "this_year": {
      currentStart = new Date(now.getFullYear(), 0, 1, 0, 0, 0);
      currentEnd = new Date(now.getFullYear(), 11, 31, 23, 59, 59);
      prevStart = new Date(now.getFullYear() - 1, 0, 1, 0, 0, 0);
      prevEnd = new Date(now.getFullYear() - 1, 11, 31, 23, 59, 59);
      break;
    }
    case "custom": {
      const parseCustomDate = (value, isEndDate) => {
        const dateOnly = typeof value === "string" && value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (dateOnly) {
          return new Date(
            Number(dateOnly[1]),
            Number(dateOnly[2]) - 1,
            Number(dateOnly[3]),
            isEndDate ? 23 : 0,
            isEndDate ? 59 : 0,
            isEndDate ? 59 : 0,
          );
        }
        return new Date(value);
      };
      currentStart = customStart ? parseCustomDate(customStart, false) : new Date(now.getFullYear(), now.getMonth(), 1);
      currentEnd = customEnd ? parseCustomDate(customEnd, true) : new Date(now);
      const diffMs = currentEnd - currentStart;
      prevEnd = new Date(currentStart.getTime() - 1000);
      prevStart = new Date(prevEnd.getTime() - diffMs);
      break;
    }
    default: {
      // Default to last 30 days
      currentEnd = new Date(now);
      currentStart = new Date(now);
      currentStart.setDate(currentStart.getDate() - 30);
      prevEnd = new Date(currentStart);
      prevStart = new Date(prevEnd);
      prevStart.setDate(prevStart.getDate() - 30);
      break;
    }
  }

  const fmt = (d) => {
    const pad = (value) => String(value).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  };
  return {
    currentStart: fmt(currentStart),
    currentEnd: fmt(currentEnd),
    prevStart: fmt(prevStart),
    prevEnd: fmt(prevEnd),
  };
}

const getPercentageChange = (curr, prev) => {
  const c = Number(curr) || 0;
  const p = Number(prev) || 0;
  if (p === 0) return c > 0 ? 100 : 0;
  return Number((((c - p) / p) * 100).toFixed(1));
};

// 1. Overview & KPI Metrics with previous-period comparison
const getMetrics = async (req, res) => {
  try {
    const { range = "30days", startDate, endDate } = req.query;
    const { currentStart, currentEnd, prevStart, prevEnd } = getDateRanges(range, startDate, endDate);

    // Current period metrics
    const [currOrders] = await db.query(
      `SELECT
         COUNT(*) as total_orders,
         SUM(CASE WHEN order_status = 'completed' THEN 1 ELSE 0 END) as completed_orders,
         SUM(CASE WHEN order_status IN ('cancelled', 'declined') THEN 1 ELSE 0 END) as cancelled_orders,
         SUM(CASE WHEN order_status = 'pending' THEN 1 ELSE 0 END) as pending_orders,
         COALESCE(SUM(CASE WHEN order_status = 'completed' THEN total_amount ELSE 0 END), 0) as total_sales,
         COALESCE(SUM(CASE WHEN order_status = 'completed' THEN platform_commission_amount ELSE 0 END), 0) as platform_commission
       FROM orders
       WHERE created_at BETWEEN ? AND ?`,
      [currentStart, currentEnd]
    );

    // Previous period metrics
    const [prevOrders] = await db.query(
      `SELECT
         COUNT(*) as total_orders,
         SUM(CASE WHEN order_status = 'completed' THEN 1 ELSE 0 END) as completed_orders,
         SUM(CASE WHEN order_status IN ('cancelled', 'declined') THEN 1 ELSE 0 END) as cancelled_orders,
         COALESCE(SUM(CASE WHEN order_status = 'completed' THEN total_amount ELSE 0 END), 0) as total_sales,
         COALESCE(SUM(CASE WHEN order_status = 'completed' THEN platform_commission_amount ELSE 0 END), 0) as platform_commission
       FROM orders
       WHERE created_at BETWEEN ? AND ?`,
      [prevStart, prevEnd]
    );

    // Registrations
    const [currUsers] = await db.query(
      `SELECT
         COUNT(*) as total_registrations,
         SUM(CASE WHEN role = 'buyer' THEN 1 ELSE 0 END) as new_buyers,
         SUM(CASE WHEN role = 'gardener' THEN 1 ELSE 0 END) as new_gardeners
       FROM users
       WHERE created_at BETWEEN ? AND ?`,
      [currentStart, currentEnd]
    );

    const [prevUsers] = await db.query(
      `SELECT COUNT(*) as total_registrations
       FROM users
       WHERE created_at BETWEEN ? AND ?`,
      [prevStart, prevEnd]
    );

    // Negotiations
    const [negotiations] = await db.query(
      `SELECT
         COUNT(*) as total_negotiations,
         SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending_negotiations,
         SUM(CASE WHEN status IN ('accepted', 'converted_to_order') THEN 1 ELSE 0 END) as accepted_negotiations,
         SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) as rejected_negotiations
       FROM negotiations
       WHERE created_at BETWEEN ? AND ?`,
      [currentStart, currentEnd]
    );

    // Active complaints / disputes
    const [complaints] = await db.query(
      `SELECT
         COUNT(*) as total_complaints,
         SUM(CASE WHEN status IN ('opened', 'under_review', 'more_info_needed') THEN 1 ELSE 0 END) as active_complaints
       FROM disputes
       WHERE created_at BETWEEN ? AND ?`,
      [currentStart, currentEnd]
    );

    // Active buyers & gardeners in current period
    const [activeUsers] = await db.query(
      `SELECT
         COUNT(DISTINCT buyer_user_id) as active_buyers,
         COUNT(DISTINCT gardener_user_id) as active_gardeners
       FROM orders
       WHERE created_at BETWEEN ? AND ?`,
      [currentStart, currentEnd]
    );

    // New products listed
    const [productsCount] = await db.query(
      `SELECT COUNT(*) as new_products FROM products WHERE created_at BETWEEN ? AND ?`,
      [currentStart, currentEnd]
    );

    const curr = currOrders[0] || {};
    const prev = prevOrders[0] || {};
    const uCurr = currUsers[0] || {};
    const neg = negotiations[0] || {};
    const comp = complaints[0] || {};
    const act = activeUsers[0] || {};

    const avgOrderValue = curr.completed_orders > 0 
      ? Number((curr.total_sales / curr.completed_orders).toFixed(2)) 
      : 0;

    const cancellationRate = curr.total_orders > 0
      ? Number(((curr.cancelled_orders / curr.total_orders) * 100).toFixed(1))
      : 0;

    const totalNegs = Number(neg.total_negotiations) || 0;
    const negotiationSuccessRate = totalNegs > 0
      ? Number(((Number(neg.accepted_negotiations) / totalNegs) * 100).toFixed(1))
      : 0;

    return res.status(200).json({
      success: true,
      timeframe: { range, currentStart, currentEnd, prevStart, prevEnd },
      metrics: {
        total_orders: {
          value: Number(curr.total_orders) || 0,
          growth: getPercentageChange(curr.total_orders, prev.total_orders),
        },
        completed_orders: {
          value: Number(curr.completed_orders) || 0,
          growth: getPercentageChange(curr.completed_orders, prev.completed_orders),
        },
        cancelled_orders: {
          value: Number(curr.cancelled_orders) || 0,
        },
        pending_orders: {
          value: Number(curr.pending_orders) || 0,
        },
        total_sales: {
          value: Number(curr.total_sales) || 0,
          growth: getPercentageChange(curr.total_sales, prev.total_sales),
        },
        platform_commission: {
          value: Number(curr.platform_commission) || 0,
          growth: getPercentageChange(curr.platform_commission, prev.platform_commission),
        },
        new_registrations: {
          value: Number(uCurr.total_registrations) || 0,
          growth: getPercentageChange(uCurr.total_registrations, prevUsers[0]?.total_registrations),
          new_buyers: Number(uCurr.new_buyers) || 0,
          new_gardeners: Number(uCurr.new_gardeners) || 0,
        },
        new_products: Number(productsCount[0]?.new_products) || 0,
        active_buyers: Number(act.active_buyers) || 0,
        active_gardeners: Number(act.active_gardeners) || 0,
        avg_order_value: avgOrderValue,
        cancellation_rate: cancellationRate,
        negotiations: {
          total: totalNegs,
          pending: Number(neg.pending_negotiations) || 0,
          accepted: Number(neg.accepted_negotiations) || 0,
          rejected: Number(neg.rejected_negotiations) || 0,
          success_rate: negotiationSuccessRate,
        },
        complaints: {
          total: Number(comp.total_complaints) || 0,
          active: Number(comp.active_complaints) || 0,
        },
      },
    });
  } catch (error) {
    console.error("Analytics getMetrics Error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch analytics metrics." });
  }
};

// 2. Interactive Charts Data (10 distinct real datasets)
const getChartsData = async (req, res) => {
  try {
    const { range = "30days", startDate, endDate } = req.query;
    const { currentStart, currentEnd } = getDateRanges(range, startDate, endDate);

    // 1. Revenue & Sales Over Time (Daily / Monthly buckets)
    const [revenueTimeline] = await db.query(
      `SELECT
         DATE(created_at) as date,
         COALESCE(SUM(CASE WHEN order_status = 'completed' THEN total_amount ELSE 0 END), 0) as revenue,
         COALESCE(SUM(CASE WHEN order_status = 'completed' THEN platform_commission_amount ELSE 0 END), 0) as commission,
         COUNT(*) as orders_count
       FROM orders
       WHERE created_at BETWEEN ? AND ?
       GROUP BY DATE(created_at)
       ORDER BY DATE(created_at) ASC`,
      [currentStart, currentEnd]
    );

    // 2. Order Status Breakdown (Doughnut chart)
    const [statusBreakdown] = await db.query(
      `SELECT order_status as status, COUNT(*) as count
       FROM orders
       WHERE created_at BETWEEN ? AND ?
       GROUP BY order_status`,
      [currentStart, currentEnd]
    );

    // 3. User Registration Growth over time
    const [registrationTrend] = await db.query(
      `SELECT
         DATE(created_at) as date,
         SUM(CASE WHEN role = 'buyer' THEN 1 ELSE 0 END) as buyers,
         SUM(CASE WHEN role = 'gardener' THEN 1 ELSE 0 END) as gardeners
       FROM users
       WHERE created_at BETWEEN ? AND ?
       GROUP BY DATE(created_at)
       ORDER BY DATE(created_at) ASC`,
      [currentStart, currentEnd]
    );

    // 4. Top Selling Produce Items
    const [topProducts] = await db.query(
      `SELECT
         oi.product_name_snapshot as product_name,
         oi.unit_snapshot,
         SUM(oi.quantity) as total_quantity,
         SUM(oi.line_total) as total_revenue
       FROM order_items oi
       JOIN orders o ON oi.order_id = o.order_id
       WHERE o.created_at BETWEEN ? AND ? AND o.order_status = 'completed'
       GROUP BY oi.product_name_snapshot, oi.unit_snapshot
       ORDER BY total_revenue DESC
       LIMIT 8`,
      [currentStart, currentEnd]
    );

    // Keep sales volume visible even when lower-priced products rank below by revenue.
    const [topProductsByQuantity] = await db.query(
      `SELECT
         oi.product_name_snapshot as product_name,
         oi.unit_snapshot,
         SUM(oi.quantity) as total_quantity,
         SUM(oi.line_total) as total_revenue
       FROM order_items oi
       JOIN orders o ON oi.order_id = o.order_id
       WHERE o.created_at BETWEEN ? AND ? AND o.order_status = 'completed'
       GROUP BY oi.product_name_snapshot, oi.unit_snapshot
       ORDER BY total_quantity DESC, total_revenue DESC
       LIMIT 8`,
      [currentStart, currentEnd]
    );

    // 5. Top Performing Gardeners
    const [topGardeners] = await db.query(
      `SELECT
         u.user_id,
         u.full_name,
         COUNT(DISTINCT o.order_id) as completed_orders,
         COALESCE(SUM(o.gardener_earnings), 0) as earnings,
         COALESCE(SUM(o.total_amount), 0) as gross_sales
       FROM orders o
       JOIN users u ON o.gardener_user_id = u.user_id
       WHERE o.created_at BETWEEN ? AND ? AND o.order_status = 'completed'
       GROUP BY u.user_id, u.full_name
       ORDER BY gross_sales DESC
       LIMIT 8`,
      [currentStart, currentEnd]
    );

    const [topGardenersByOrders] = await db.query(
      `SELECT
         u.user_id,
         u.full_name,
         COUNT(DISTINCT o.order_id) as completed_orders,
         COALESCE(SUM(o.gardener_earnings), 0) as earnings,
         COALESCE(SUM(o.total_amount), 0) as gross_sales
       FROM orders o
       JOIN users u ON o.gardener_user_id = u.user_id
       WHERE o.created_at BETWEEN ? AND ? AND o.order_status = 'completed'
       GROUP BY u.user_id, u.full_name
       ORDER BY completed_orders DESC, gross_sales DESC
       LIMIT 8`,
      [currentStart, currentEnd]
    );

    // 6. Category Performance
    const [categoryPerformance] = await db.query(
      `SELECT
         p.category,
         COUNT(DISTINCT oi.order_id) as orders_count,
         SUM(oi.line_total) as total_revenue
       FROM order_items oi
       JOIN products p ON oi.product_id = p.product_id
       JOIN orders o ON oi.order_id = o.order_id
       WHERE o.created_at BETWEEN ? AND ? AND o.order_status = 'completed'
       GROUP BY p.category
       ORDER BY total_revenue DESC`,
      [currentStart, currentEnd]
    );

    // 7. Neighborhood Sales Comparison (Rooftop Locations)
    const [neighborhoodSales] = await db.query(
      `SELECT
         COALESCE(gp.general_area, 'Hyperlocal Urban') as neighborhood,
         COUNT(o.order_id) as orders_count,
         COALESCE(SUM(o.total_amount), 0) as total_sales
       FROM orders o
       LEFT JOIN gardener_profiles gp ON o.gardener_user_id = gp.user_id
       WHERE o.created_at BETWEEN ? AND ? AND o.order_status = 'completed'
       GROUP BY gp.general_area
       ORDER BY total_sales DESC
       LIMIT 8`,
      [currentStart, currentEnd]
    );

    // 8. Negotiation Funnel & Status Comparison
    const [negotiationFunnel] = await db.query(
      `SELECT
         status,
         COUNT(*) as count,
         COALESCE(AVG(accepted_unit_price), 0) as avg_agreed_price
       FROM negotiations
       WHERE created_at BETWEEN ? AND ?
       GROUP BY status`,
      [currentStart, currentEnd]
    );

    // 9. Monthly Sales Comparison (Current Year by Month)
    const [monthlyComparison] = await db.query(
      `SELECT
         DATE_FORMAT(created_at, '%b %Y') as month_label,
         MONTH(created_at) as month_num,
         COALESCE(SUM(CASE WHEN order_status = 'completed' THEN total_amount ELSE 0 END), 0) as sales,
         COALESCE(SUM(CASE WHEN order_status = 'completed' THEN platform_commission_amount ELSE 0 END), 0) as commission,
         COUNT(*) as total_orders
       FROM orders
       WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 12 MONTH)
       GROUP BY DATE_FORMAT(created_at, '%b %Y'), MONTH(created_at), YEAR(created_at)
       ORDER BY YEAR(created_at) ASC, MONTH(created_at) ASC`
    );

    // 10. Delivery Type Breakdown (Home Delivery vs Self Pickup)
    const [deliveryBreakdown] = await db.query(
      `SELECT
         COALESCE(delivery_type, 'pickup') as type,
         COUNT(*) as count,
         COALESCE(SUM(total_amount), 0) as revenue
       FROM orders
       WHERE created_at BETWEEN ? AND ?
       GROUP BY delivery_type`,
      [currentStart, currentEnd]
    );

    return res.status(200).json({
      success: true,
      charts: {
        revenueTimeline,
        statusBreakdown,
        registrationTrend,
        topProducts,
        topProductsByQuantity,
        topGardeners,
        topGardenersByOrders,
        categoryPerformance,
        neighborhoodSales,
        negotiationFunnel,
        monthlyComparison,
        deliveryBreakdown,
      },
    });
  } catch (error) {
    console.error("Analytics getChartsData Error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch analytics charts." });
  }
};

// 3. Export Analytics Report as CSV
const exportCSV = async (req, res) => {
  try {
    const { range = "30days", startDate, endDate } = req.query;
    const { currentStart, currentEnd } = getDateRanges(range, startDate, endDate);

    const [orders] = await db.query(
      `SELECT
         o.order_id,
         o.order_number,
         b.full_name as buyer_name,
         g.full_name as gardener_name,
         o.total_amount,
         o.platform_commission_amount,
         o.gardener_earnings,
         o.order_status,
         o.payment_method,
         o.delivery_type,
         o.created_at
       FROM orders o
       JOIN users b ON o.buyer_user_id = b.user_id
       JOIN users g ON o.gardener_user_id = g.user_id
       WHERE o.created_at BETWEEN ? AND ?
       ORDER BY o.created_at DESC`,
      [currentStart, currentEnd]
    );

    let csv = "Order ID,Order Number,Buyer,Gardener,Total (BDT),Commission (BDT),Gardener Net (BDT),Status,Payment,Delivery,Date\n";
    for (const ord of orders) {
      csv += `"${ord.order_id}","${ord.order_number}","${(ord.buyer_name || '').replace(/"/g, '""')}","${(ord.gardener_name || '').replace(/"/g, '""')}",${ord.total_amount},${ord.platform_commission_amount || 0},${ord.gardener_earnings || 0},"${ord.order_status}","${ord.payment_method}","${ord.delivery_type || 'pickup'}","${new Date(ord.created_at).toISOString()}"\n`;
    }

    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename=agrilink_analytics_${range}_${Date.now()}.csv`);
    return res.status(200).send(csv);
  } catch (error) {
    console.error("Analytics exportCSV Error:", error);
    return res.status(500).json({ success: false, message: "Failed to export CSV." });
  }
};

module.exports = {
  getMetrics,
  getChartsData,
  exportCSV,
};

