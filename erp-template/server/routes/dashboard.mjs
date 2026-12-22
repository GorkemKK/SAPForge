import { isModuleEnabled, round2, sendJson } from '../http-utils.mjs';
import { getFinanceSummary } from '../services/ledger.mjs';
import { getActiveTcodes } from '../tcodes.mjs';

export async function handleDashboardRoutes({ method, pathname, res, db, config }) {
  if (method !== 'GET' || pathname !== '/api/dashboard') return false;

  const kpis = {
    totalMaterials: 0,
    lowStockCount: 0,
    inventoryValue: 0,
    openPurchaseOrders: 0,
    totalCustomers: 0,
    totalOrders: 0,
    totalInvoices: 0,
    salesVolume: 0,
    totalIncome: 0,
    totalExpense: 0,
    netBalance: 0,
    employeeCount: 0,
    pendingLeaves: 0,
    activeWorkOrders: 0,
    bomCount: 0,
  };

  let lowStockAlerts = [];
  const moduleStats = {};

  if (isModuleEnabled(config, 'MM')) {
    const mats = await db.queryAll(
      'SELECT id, code, name, category, unit, stock_qty, min_stock, unit_price, warehouse FROM mm_materials ORDER BY stock_qty ASC'
    );
    const openPos = await db.queryOne(
      "SELECT COUNT(*) AS cnt FROM mm_purchase_orders WHERE status IN ('DRAFT', 'ORDERED')"
    );
    const inventoryValue = mats.reduce(
      (sum, m) => sum + Number(m.stock_qty || 0) * Number(m.unit_price || 0),
      0
    );
    lowStockAlerts = mats.filter((m) => Number(m.stock_qty || 0) <= Number(m.min_stock || 0));

    kpis.totalMaterials = mats.length;
    kpis.lowStockCount = lowStockAlerts.length;
    kpis.inventoryValue = round2(inventoryValue);
    kpis.openPurchaseOrders = Number(openPos?.cnt ?? 0);

    const byCategory = {};
    for (const m of mats) {
      const key = m.category || 'Other';
      byCategory[key] = round2(
        (byCategory[key] || 0) + Number(m.stock_qty || 0) * Number(m.unit_price || 0)
      );
    }

    moduleStats.MM = {
      totalMaterials: mats.length,
      lowStockCount: lowStockAlerts.length,
      inventoryValue: round2(inventoryValue),
      openPurchaseOrders: kpis.openPurchaseOrders,
      byCategory: Object.entries(byCategory).map(([category, value]) => ({ category, value })),
    };
  }

  if (isModuleEnabled(config, 'SD')) {
    const custCnt = await db.queryOne('SELECT COUNT(*) AS cnt FROM sd_customers');
    const orders = await db.queryAll('SELECT status, total_amount FROM sd_orders');
    const invCnt = await db.queryOne('SELECT COUNT(*) AS cnt FROM sd_invoices');

    const salesVolume = orders
      .filter((o) => o.status !== 'CANCELLED')
      .reduce((sum, o) => sum + Number(o.total_amount || 0), 0);

    kpis.totalCustomers = Number(custCnt?.cnt ?? 0);
    kpis.totalOrders = orders.length;
    kpis.totalInvoices = Number(invCnt?.cnt ?? 0);
    kpis.salesVolume = round2(salesVolume);

    moduleStats.SD = {
      totalCustomers: kpis.totalCustomers,
      totalOrders: kpis.totalOrders,
      totalInvoices: kpis.totalInvoices,
      salesVolume: kpis.salesVolume,
    };
  }

  if (isModuleEnabled(config, 'FI')) {
    const summary = await getFinanceSummary(db, config);
    kpis.totalIncome = summary.totalIncome;
    kpis.totalExpense = summary.totalExpense;
    kpis.netBalance = summary.netBalance;

    moduleStats.FI = {
      totalIncome: summary.totalIncome,
      totalExpense: summary.totalExpense,
      netBalance: summary.netBalance,
      totalVat: summary.totalVat,
      monthlySeries: summary.monthlySeries,
    };
  }

  if (isModuleEnabled(config, 'HR')) {
    const empCnt = await db.queryOne(
      "SELECT COUNT(*) AS cnt FROM hr_employees WHERE status = 'ACTIVE'"
    );
    const leaveCnt = await db.queryOne(
      "SELECT COUNT(*) AS cnt FROM hr_leaves WHERE status = 'PENDING'"
    );
    kpis.employeeCount = Number(empCnt?.cnt ?? 0);
    kpis.pendingLeaves = Number(leaveCnt?.cnt ?? 0);
    moduleStats.HR = {
      employeeCount: kpis.employeeCount,
      pendingLeaves: kpis.pendingLeaves,
    };
  }

  if (isModuleEnabled(config, 'PP')) {
    const bomCnt = await db.queryOne('SELECT COUNT(*) AS cnt FROM pp_boms');
    const activeWo = await db.queryOne(
      "SELECT COUNT(*) AS cnt FROM pp_work_orders WHERE status IN ('PLANNED', 'IN_PROGRESS')"
    );
    kpis.bomCount = Number(bomCnt?.cnt ?? 0);
    kpis.activeWorkOrders = Number(activeWo?.cnt ?? 0);
    moduleStats.PP = {
      bomCount: kpis.bomCount,
      activeWorkOrders: kpis.activeWorkOrders,
    };
  }

  const recentActivity = await db.queryAll(
    'SELECT id, user_name, action, entity, entity_id, details, created_at FROM audit_logs ORDER BY id DESC LIMIT 12'
  );

  sendJson(res, 200, {
    kpis,
    lowStockAlerts,
    recentActivity,
    moduleStats,
    tcodes: getActiveTcodes(config),
  });
  return true;
}
