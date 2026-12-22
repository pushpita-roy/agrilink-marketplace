const express = require("express");
const financialController = require("../controllers/financialController");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/requireRole");

const router = express.Router();
router.use(authMiddleware);

router.get("/gardener/statement", requireRole("gardener"), financialController.getGardenerStatement);
router.post("/gardener/settlements", requireRole("gardener"), financialController.submitSettlement);

router.get("/admin/dashboard", requireRole("admin"), financialController.getAdminDashboard);
router.get("/admin/settlements", requireRole("admin"), financialController.listSettlements);
router.patch("/admin/settlements/:settlementId", requireRole("admin"), financialController.verifySettlement);
router.get("/admin/expenses", requireRole("admin"), financialController.listExpenses);
router.post("/admin/expenses", requireRole("admin"), financialController.createExpense);
router.get("/admin/export.csv", requireRole("admin"), financialController.exportDashboardCsv);

module.exports = router;
