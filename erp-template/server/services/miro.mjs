import {
  httpError,
  isModuleEnabled,
  parsePositiveInt,
  round2,
  sanitizeText,
  todayIsoDate,
  toNumber,
} from '../http-utils.mjs';
import { fromMinor, postDocument, toMinor } from './ledger.mjs';
import { nextNumber } from './number-range.mjs';

function computeVendorInvoicePaymentState(row) {
  const totalMinor = Number(row?.total_minor || 0);
  const paidMinor = Math.max(0, Number(row?.paid_minor || 0));
  const remainingMinor = Math.max(0, totalMinor - paidMinor);
  let paymentStatus = 'OPEN';
  if (String(row?.status || '').toUpperCase() === 'CANCELLED') {
    paymentStatus = 'CANCELLED';
  } else if (remainingMinor === 0 && totalMinor > 0) {
    paymentStatus = 'PAID';
  } else if (paidMinor > 0) {
    paymentStatus = 'PARTIAL';
  }
  return {
    paid_minor: paidMinor,
    paid_amount: fromMinor(paidMinor),
    remaining_minor: remainingMinor,
    remaining_amount: fromMinor(remainingMinor),
    payment_status: paymentStatus,
  };
}

function allocateAcrossLines(totalMinor, weights) {
  const n = weights.length;
  if (n === 0) return [];
  const totalWeight = weights.reduce((s, w) => s + w, 0);
  const out = new Array(n).fill(0);
  let remaining = totalMinor;
  for (let i = 0; i < n; i++) {
    if (i === n - 1) {
      out[i] = remaining;
    } else if (totalWeight > 0) {
      const share = Math.round((totalMinor * weights[i]) / totalWeight);
      out[i] = share;
      remaining -= share;
    }
  }
  return out;
}

export async function listOpenGrItems(db) {
  const rows = await db.queryAll(
    `SELECT
       i.id AS mat_doc_item_id,
       i.document_id AS mat_doc_id,
       d.mat_doc_no,
       d.posting_date,
       d.reference,
       d.gr_clearing_account,
       i.line_no,
       i.material_id,
       m.code AS material_code,
       m.name AS material_name,
       i.unit,
       i.quantity AS gr_qty,
       i.invoiced_qty,
       i.amount_minor AS gr_total_minor,
       i.invoiced_gr_minor,
       i.po_id,
       p.po_no,
       p.vendor_id,
       p.vendor_name
     FROM mm_material_document_items i
     INNER JOIN mm_material_documents d ON d.id = i.document_id
     INNER JOIN mm_materials m ON m.id = i.material_id
     LEFT JOIN mm_purchase_orders p ON p.id = i.po_id
     WHERE d.movement_type = '101'
       AND d.cancelled_by IS NULL
       AND d.gr_clearing_account = '329'
     ORDER BY d.id DESC, i.line_no ASC`
  );

  return rows
    .map((r) => {
      const grQty = toNumber(r.gr_qty, 0);
      const invoicedQty = toNumber(r.invoiced_qty, 0);
      const openQty = round2(grQty - invoicedQty);
      const grTotalMinor = Number(r.gr_total_minor || 0);
      const invoicedGrMinor = Number(r.invoiced_gr_minor || 0);
      const openGrMinor = Math.max(0, grTotalMinor - invoicedGrMinor);
      const grUnitPrice = grQty > 0 ? round2(grTotalMinor / 100 / grQty) : 0;
      return {
        mat_doc_item_id: r.mat_doc_item_id,
        mat_doc_id: r.mat_doc_id,
        mat_doc_no: r.mat_doc_no,
        posting_date: r.posting_date,
        reference: r.reference || '',
        gr_clearing_account: r.gr_clearing_account,
        line_no: Number(r.line_no),
        material_id: r.material_id,
        material_code: r.material_code,
        material_name: r.material_name,
        unit: r.unit || 'ADET',
        gr_qty: grQty,
        invoiced_qty: invoicedQty,
        open_qty: openQty,
        gr_total_minor: grTotalMinor,
        open_gr_minor: openGrMinor,
        open_gr_amount: fromMinor(openGrMinor),
        gr_unit_price: grUnitPrice,
        po_id: r.po_id ?? null,
        po_no: r.po_no || '',
        vendor_id: r.vendor_id ?? null,
        vendor_name: r.vendor_name || '',
      };
    })
    .filter((r) => r.open_qty > 0.0001);
}

export async function listVendorInvoices(db) {
  const invoices = await db.queryAll('SELECT * FROM mm_vendor_invoices ORDER BY id DESC');
  if (invoices.length === 0) return [];

  const invIds = invoices.map((i) => i.id);
  const invPlaceholders = invIds.map(() => '?').join(',');
  const allItems = await db.queryAll(
    `SELECT vi.*, m.code AS material_code, m.name AS material_name, d.mat_doc_no
     FROM mm_vendor_invoice_items vi
     LEFT JOIN mm_materials m ON m.id = vi.material_id
     LEFT JOIN mm_material_documents d ON d.id = vi.mat_doc_id
     WHERE vi.vendor_invoice_id IN (${invPlaceholders})
     ORDER BY vi.vendor_invoice_id ASC, vi.line_no ASC`,
    invIds
  );

  const itemMap = new Map();
  for (const it of allItems) {
    if (!itemMap.has(it.vendor_invoice_id)) itemMap.set(it.vendor_invoice_id, []);
    itemMap.get(it.vendor_invoice_id).push({
      id: it.id,
      line_no: Number(it.line_no),
      mat_doc_id: it.mat_doc_id,
      mat_doc_no: it.mat_doc_no || '',
      mat_doc_item_id: it.mat_doc_item_id,
      material_id: it.material_id,
      material_code: it.material_code || '',
      material_name: it.material_name || '',
      quantity: toNumber(it.quantity, 0),
      gr_amount_minor: Number(it.gr_amount_minor || 0),
      gr_amount: fromMinor(it.gr_amount_minor),
      invoice_amount_minor: Number(it.invoice_amount_minor || 0),
      invoice_amount: fromMinor(it.invoice_amount_minor),
      price_variance_minor: Number(it.price_variance_minor || 0),
      price_variance: fromMinor(it.price_variance_minor),
      stock_adj_minor: Number(it.stock_adj_minor || 0),
      stock_adj: fromMinor(it.stock_adj_minor),
      pnl_adj_minor: Number(it.pnl_adj_minor || 0),
      pnl_adj: fromMinor(it.pnl_adj_minor),
      vat_minor: Number(it.vat_minor || 0),
      vat_amount: fromMinor(it.vat_minor),
    });
  }

  const fiIds = Array.from(
    new Set(
      invoices
        .flatMap((i) => [i.fi_document_id, i.reversal_fi_document_id])
        .filter((id) => id != null)
    )
  );
  const fiMap = new Map();
  if (fiIds.length > 0) {
    const fiPlaceholders = fiIds.map(() => '?').join(',');
    const fiRows = await db.queryAll(
      `SELECT id, doc_no FROM fi_documents WHERE id IN (${fiPlaceholders})`,
      fiIds
    );
    for (const f of fiRows) fiMap.set(f.id, f.doc_no);
  }

  return invoices.map((inv) => ({
    id: inv.id,
    invoice_no: inv.invoice_no,
    vendor_invoice_no: inv.vendor_invoice_no,
    vendor_id: inv.vendor_id ?? null,
    vendor_name: inv.vendor_name || '',
    po_id: inv.po_id ?? null,
    invoice_date: inv.invoice_date,
    currency: inv.currency || 'TRY',
    subtotal_minor: Number(inv.subtotal_minor || 0),
    subtotal: fromMinor(inv.subtotal_minor),
    vat_rate: toNumber(inv.vat_rate, 0),
    vat_minor: Number(inv.vat_minor || 0),
    vat_amount: fromMinor(inv.vat_minor),
    total_minor: Number(inv.total_minor || 0),
    total_amount: fromMinor(inv.total_minor),
    status: inv.status,
    ...computeVendorInvoicePaymentState(inv),
    fi_document_id: inv.fi_document_id ?? null,
    fi_document_no: inv.fi_document_id ? fiMap.get(inv.fi_document_id) || null : null,
    reversal_fi_document_id: inv.reversal_fi_document_id ?? null,
    reversal_fi_document_no: inv.reversal_fi_document_id
      ? fiMap.get(inv.reversal_fi_document_id) || null
      : null,
    cancelled_at: inv.cancelled_at || null,
    cancel_reason: inv.cancel_reason || '',
    created_by: inv.created_by || '',
    created_at: inv.created_at,
    items: itemMap.get(inv.id) || [],
  }));
}

export async function postVendorInvoice(db, payload = {}, user = null, config = {}) {
  const fiEnabled = isModuleEnabled(config, 'FI');
  const vendorInvoiceNo = sanitizeText(payload.vendor_invoice_no || '', 100);
  if (!vendorInvoiceNo) {
    throw httpError(422, 'VALIDATION_ERROR', 'vendor_invoice_no is required');
  }

  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  if (rawItems.length === 0) {
    throw httpError(422, 'VALIDATION_ERROR', 'At least one GR item is required');
  }

  const defaultVatRate = toNumber(config?.localization?.vatRate, 20);
  const vatRate =
    payload.vat_rate != null
      ? Math.max(0, toNumber(payload.vat_rate, defaultVatRate))
      : defaultVatRate;
  const invoiceDate = /^\d{4}-\d{2}-\d{2}/.test(String(payload.invoice_date || ''))
    ? String(payload.invoice_date).slice(0, 10)
    : todayIsoDate();
  const fiscalYear = Number(invoiceDate.slice(0, 4));
  const currency = sanitizeText(payload.currency || config?.localization?.currency || 'TRY', 10);

  return db.transaction(async (tx) => {
    const invoiceNo = await nextNumber(tx, 'VENDOR_INVOICE', fiscalYear);
    const requestedVendorId = parsePositiveInt(payload.vendor_id);
    let vendorId = requestedVendorId;
    let vendorName = sanitizeText(payload.vendor_name || '', 200);
    let poId = parsePositiveInt(payload.po_id);

    const preparedLines = [];
    let totalGrMinor = 0;
    let subtotalMinor = 0;

    for (let idx = 0; idx < rawItems.length; idx++) {
      const raw = rawItems[idx] || {};
      const matDocItemId = parsePositiveInt(raw.mat_doc_item_id);
      const qty = round2(toNumber(raw.quantity, 0));
      if (!matDocItemId || qty <= 0) {
        throw httpError(
          422,
          'INVALID_QUANTITY',
          `Item ${idx + 1}: valid mat_doc_item_id and positive quantity are required`
        );
      }

      const grItem = await tx.queryOne('SELECT * FROM mm_material_document_items WHERE id = ?', [
        matDocItemId,
      ]);
      if (!grItem) {
        throw httpError(404, 'GR_ITEM_NOT_FOUND', `GR item ${matDocItemId} not found`);
      }

      const grDoc = await tx.queryOne('SELECT * FROM mm_material_documents WHERE id = ?', [
        grItem.document_id,
      ]);
      if (!grDoc || grDoc.movement_type !== '101' || grDoc.cancelled_by != null) {
        throw httpError(
          409,
          'GR_NOT_INVOICEABLE',
          `Goods receipt ${grDoc?.mat_doc_no || grItem.document_id} is not open for invoicing`
        );
      }
      if (grDoc.gr_clearing_account === '320') {
        throw httpError(
          409,
          'LEGACY_GR_ALREADY_POSTED_TO_AP',
          `Legacy goods receipt ${grDoc.mat_doc_no} was already credited directly to 320 and cannot be invoiced via MIRO`
        );
      }
      if (fiEnabled && grDoc.gr_clearing_account !== '329') {
        throw httpError(
          409,
          'GR_NOT_INVOICEABLE',
          `Goods receipt ${grDoc.mat_doc_no} does not have a 329 GR/IR clearing posting`
        );
      }

      const grQty = toNumber(grItem.quantity, 0);
      const prevInvoicedQty = toNumber(grItem.invoiced_qty, 0);
      const prevInvoicedMinor = Number(grItem.invoiced_gr_minor || 0);
      const openQty = round2(grQty - prevInvoicedQty);
      const openGrMinor = Math.max(0, Number(grItem.amount_minor || 0) - prevInvoicedMinor);

      if (qty > openQty + 0.0001) {
        throw httpError(
          409,
          'EXCEEDS_OPEN_GR_QTY',
          `Item ${idx + 1}: invoice qty (${qty}) exceeds open GR qty (${openQty})`
        );
      }

      // Condition 3: closing line drains exact remaining GR minor balance so 329 reaches 0.00
      const isClosingLine = Math.abs(qty - openQty) < 0.0001;
      const grAmountMinor = isClosingLine
        ? openGrMinor
        : Math.min(openGrMinor, Math.round((Number(grItem.amount_minor || 0) * qty) / grQty));

      const nextInvoicedQty = round2(prevInvoicedQty + qty);
      const nextInvoicedMinor = prevInvoicedMinor + grAmountMinor;

      const upd = await tx.execute(
        `UPDATE mm_material_document_items
         SET invoiced_qty = ?, invoiced_gr_minor = ?
         WHERE id = ? AND invoiced_qty = ? AND invoiced_gr_minor = ?`,
        [
          nextInvoicedQty,
          nextInvoicedMinor,
          grItem.id,
          grItem.invoiced_qty,
          grItem.invoiced_gr_minor,
        ]
      );
      if (Number(upd?.changes ?? 0) !== 1) {
        throw httpError(
          409,
          'CONCURRENT_INVOICE_CONFLICT',
          `GR item ${grItem.id} was modified concurrently; please retry`
        );
      }

      const unitPrice =
        raw.unit_price != null &&
        Number.isFinite(Number(raw.unit_price)) &&
        Number(raw.unit_price) >= 0
          ? Number(raw.unit_price)
          : grQty > 0
            ? Number(grItem.amount_minor || 0) / 100 / grQty
            : 0;
      const invoiceAmountMinor =
        raw.invoice_amount_minor != null
          ? Math.round(Number(raw.invoice_amount_minor))
          : toMinor(qty * unitPrice);
      if (invoiceAmountMinor < 0) {
        throw httpError(
          422,
          'INVALID_AMOUNT',
          `Item ${idx + 1}: invoice amount cannot be negative`
        );
      }

      const priceVarianceMinor = invoiceAmountMinor - grAmountMinor;

      let itemVendorId = null;
      let itemVendorName = '';
      if (grItem.po_id) {
        const po = await tx.queryOne(
          'SELECT id, vendor_id, vendor_name FROM mm_purchase_orders WHERE id = ?',
          [grItem.po_id]
        );
        if (po) {
          if (!poId) poId = po.id;
          if (po.vendor_id) itemVendorId = po.vendor_id;
          if (po.vendor_name) itemVendorName = po.vendor_name;
        }
      }
      if (!itemVendorId && fiEnabled && grDoc.fi_document_id) {
        const grCreditLine = await tx.queryOne(
          `SELECT partner_id FROM fi_lines
           WHERE document_id = ? AND account_code = '329' AND credit_minor > 0
             AND partner_type = 'VENDOR' AND partner_id IS NOT NULL
           LIMIT 1`,
          [grDoc.fi_document_id]
        );
        if (grCreditLine?.partner_id) {
          itemVendorId = grCreditLine.partner_id;
        }
      }
      if (requestedVendorId && itemVendorId && itemVendorId !== requestedVendorId) {
        throw httpError(
          409,
          'VENDOR_MISMATCH',
          `Item ${idx + 1}: invoice vendor_id (${requestedVendorId}) does not match GR vendor (${itemVendorId})`
        );
      }
      if (vendorId && itemVendorId && itemVendorId !== vendorId) {
        throw httpError(
          409,
          'MIXED_VENDORS_NOT_ALLOWED',
          'All GR items in a single MIRO invoice must belong to the same vendor'
        );
      }
      if (!vendorId && itemVendorId) {
        vendorId = itemVendorId;
      }
      if (!vendorName && itemVendorName) {
        vendorName = itemVendorName;
      }

      totalGrMinor += grAmountMinor;
      subtotalMinor += invoiceAmountMinor;
      preparedLines.push({
        line_no: idx + 1,
        mat_doc_id: grDoc.id,
        mat_doc_item_id: grItem.id,
        material_id: grItem.material_id,
        quantity: qty,
        gr_amount_minor: grAmountMinor,
        invoice_amount_minor: invoiceAmountMinor,
        price_variance_minor: priceVarianceMinor,
        stock_adj_minor: 0,
        pnl_adj_minor: 0,
        vat_minor: 0,
      });
    }

    if (vendorId && !vendorName) {
      const v = await tx.queryOne('SELECT name FROM mm_vendors WHERE id = ?', [vendorId]);
      if (v) vendorName = v.name;
    }

    // Condition 4: aggregate variance per material so current stock is never double-counted
    const byMaterial = new Map();
    for (const ln of preparedLines) {
      if (!byMaterial.has(ln.material_id)) byMaterial.set(ln.material_id, []);
      byMaterial.get(ln.material_id).push(ln);
    }

    const materialFiAdjustments = [];
    for (const [materialId, lines] of byMaterial.entries()) {
      const totalQty = round2(lines.reduce((s, l) => s + l.quantity, 0));
      const totalVariance = lines.reduce((s, l) => s + l.price_variance_minor, 0);
      if (totalVariance === 0) continue;

      const mat = await tx.queryOne('SELECT * FROM mm_materials WHERE id = ?', [materialId]);
      const currentQty = toNumber(mat?.stock_qty, 0);
      const currentValueMinor = Number(mat?.stock_value_minor || 0);

      const stockRatio = currentQty <= 0 ? 0 : Math.min(1, currentQty / totalQty);
      let matStockAdj = Math.round(totalVariance * stockRatio);
      if (matStockAdj < 0) {
        matStockAdj = -Math.min(Math.abs(matStockAdj), currentValueMinor);
      }
      const matPnlAdj = totalVariance - matStockAdj;

      if (mat && matStockAdj !== 0) {
        const newValueMinor = Math.max(0, currentValueMinor + matStockAdj);
        const newMap =
          currentQty > 0 ? round2(newValueMinor / 100 / currentQty) : toNumber(mat.unit_price, 0);
        await tx.execute(
          'UPDATE mm_materials SET stock_value_minor = ?, unit_price = ? WHERE id = ?',
          [newValueMinor, newMap, materialId]
        );
      }

      const weights = lines.map((l) => Math.abs(l.price_variance_minor) || l.quantity);
      const stockAlloc = allocateAcrossLines(matStockAdj, weights);
      for (let i = 0; i < lines.length; i++) {
        lines[i].stock_adj_minor = stockAlloc[i];
        lines[i].pnl_adj_minor = lines[i].price_variance_minor - stockAlloc[i];
      }

      materialFiAdjustments.push({
        material_id: materialId,
        code: mat?.code || String(materialId),
        stock_adj_minor: matStockAdj,
        pnl_adj_minor: matPnlAdj,
      });
    }

    const vatMinor = Math.round((subtotalMinor * vatRate) / 100);
    const totalMinor = subtotalMinor + vatMinor;
    const vatAlloc = allocateAcrossLines(
      vatMinor,
      preparedLines.map((l) => l.invoice_amount_minor)
    );
    for (let i = 0; i < preparedLines.length; i++) {
      preparedLines[i].vat_minor = vatAlloc[i];
    }

    let fiDoc = null;
    if (fiEnabled && (totalMinor > 0 || totalGrMinor > 0)) {
      const fiLines = [];
      if (totalGrMinor > 0) {
        fiLines.push({
          account_code: '329',
          debit_minor: totalGrMinor,
          credit_minor: 0,
          partner_type: vendorId ? 'VENDOR' : null,
          partner_id: vendorId || null,
          text: `${invoiceNo} GR/IR ${vendorInvoiceNo}`,
        });
      }
      if (vatMinor > 0) {
        fiLines.push({
          account_code: '191',
          debit_minor: vatMinor,
          credit_minor: 0,
          text: `VAT ${vendorInvoiceNo}`,
        });
      }
      for (const adj of materialFiAdjustments) {
        if (adj.stock_adj_minor > 0) {
          fiLines.push({
            account_code: '153',
            debit_minor: adj.stock_adj_minor,
            credit_minor: 0,
            text: `MIRO var ${adj.code}`,
          });
        } else if (adj.stock_adj_minor < 0) {
          fiLines.push({
            account_code: '153',
            debit_minor: 0,
            credit_minor: Math.abs(adj.stock_adj_minor),
            text: `MIRO var ${adj.code}`,
          });
        }
        if (adj.pnl_adj_minor > 0) {
          fiLines.push({
            account_code: '621',
            debit_minor: adj.pnl_adj_minor,
            credit_minor: 0,
            text: `MIRO var (sold) ${adj.code}`,
          });
        } else if (adj.pnl_adj_minor < 0) {
          fiLines.push({
            account_code: '649',
            debit_minor: 0,
            credit_minor: Math.abs(adj.pnl_adj_minor),
            text: `MIRO fav var (sold) ${adj.code}`,
          });
        }
      }
      if (totalMinor > 0) {
        fiLines.push({
          account_code: '320',
          debit_minor: 0,
          credit_minor: totalMinor,
          partner_type: vendorId ? 'VENDOR' : null,
          partner_id: vendorId || null,
          text: `${vendorInvoiceNo} - ${vendorName || 'Vendor'}`,
        });
      }

      fiDoc = await postDocument(
        tx,
        {
          header: {
            doc_type: 'KR',
            posting_date: invoiceDate,
            document_date: invoiceDate,
            reference: vendorInvoiceNo,
            header_text: `MIRO ${vendorInvoiceNo} - ${vendorName || ''}`.trim(),
            currency,
            source: 'MM_VENDOR_INVOICE',
            source_id: invoiceNo,
          },
          lines: fiLines,
        },
        user,
        config
      );
    }

    const insertInv = await tx.execute(
      `INSERT INTO mm_vendor_invoices (
        invoice_no, vendor_invoice_no, vendor_id, vendor_name, po_id, invoice_date, currency,
        subtotal_minor, vat_rate, vat_minor, total_minor, paid_minor, status, fi_document_id,
        created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'POSTED', ?, ?, ?)`,
      [
        invoiceNo,
        vendorInvoiceNo,
        vendorId || null,
        vendorName,
        poId || null,
        invoiceDate,
        currency,
        subtotalMinor,
        vatRate,
        vatMinor,
        totalMinor,
        fiDoc ? fiDoc.id : null,
        user?.name || 'System',
        new Date().toISOString(),
      ]
    );

    const vendorInvoiceId = insertInv.insertId;
    for (const ln of preparedLines) {
      await tx.execute(
        `INSERT INTO mm_vendor_invoice_items (
          vendor_invoice_id, line_no, mat_doc_id, mat_doc_item_id, material_id,
          quantity, gr_amount_minor, invoice_amount_minor, price_variance_minor,
          stock_adj_minor, pnl_adj_minor, vat_minor
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          vendorInvoiceId,
          ln.line_no,
          ln.mat_doc_id,
          ln.mat_doc_item_id,
          ln.material_id,
          ln.quantity,
          ln.gr_amount_minor,
          ln.invoice_amount_minor,
          ln.price_variance_minor,
          ln.stock_adj_minor,
          ln.pnl_adj_minor,
          ln.vat_minor,
        ]
      );
    }

    const all = await listVendorInvoices(tx);
    return {
      invoice: all.find((x) => x.id === vendorInvoiceId),
      fiDocument: fiDoc,
    };
  });
}

export async function cancelVendorInvoice(db, invoiceId, user = null, reason = '', config = {}) {
  const id = parsePositiveInt(invoiceId);
  if (!id) {
    throw httpError(400, 'INVALID_ID', 'Invalid vendor invoice id');
  }
  const fiEnabled = isModuleEnabled(config, 'FI');
  const cleanReason = sanitizeText(reason || 'MR8M Invoice Cancel', 250);

  return db.transaction(async (tx) => {
    const inv = await tx.queryOne('SELECT * FROM mm_vendor_invoices WHERE id = ?', [id]);
    if (!inv) {
      throw httpError(404, 'NOT_FOUND', `Vendor invoice ${id} not found`);
    }
    if (inv.status === 'CANCELLED') {
      throw httpError(
        409,
        'ALREADY_CANCELLED',
        `Vendor invoice ${inv.invoice_no} is already cancelled`
      );
    }
    if (Number(inv.paid_minor || 0) > 0) {
      throw httpError(
        409,
        'INVOICE_HAS_PAYMENTS',
        `Cannot cancel vendor invoice ${inv.invoice_no}: payments exist; reverse F-53 payments first`
      );
    }

    const items = await tx.queryAll(
      'SELECT * FROM mm_vendor_invoice_items WHERE vendor_invoice_id = ? ORDER BY line_no ASC',
      [id]
    );

    let totalGrMinor = 0;
    for (const it of items) {
      totalGrMinor += Number(it.gr_amount_minor || 0);
      const grItem = await tx.queryOne('SELECT * FROM mm_material_document_items WHERE id = ?', [
        it.mat_doc_item_id,
      ]);
      if (grItem) {
        const nextQty = round2(
          Math.max(0, toNumber(grItem.invoiced_qty, 0) - toNumber(it.quantity, 0))
        );
        const nextMinor = Math.max(
          0,
          Number(grItem.invoiced_gr_minor || 0) - Number(it.gr_amount_minor || 0)
        );
        await tx.execute(
          'UPDATE mm_material_document_items SET invoiced_qty = ?, invoiced_gr_minor = ? WHERE id = ?',
          [nextQty, nextMinor, grItem.id]
        );
      }
    }

    // Reverse ONLY what was originally posted per account (stock_adj_minor & pnl_adj_minor).
    // Never recalculate pnl_adj_minor against unrelated subsequent goods receipts.
    const byMaterial = new Map();
    for (const it of items) {
      if (!byMaterial.has(it.material_id)) byMaterial.set(it.material_id, []);
      byMaterial.get(it.material_id).push(it);
    }

    const revMaterialAdjs = [];
    for (const [materialId, mItems] of byMaterial.entries()) {
      const totalQty = round2(mItems.reduce((s, l) => s + toNumber(l.quantity, 0), 0));
      const origStockAdj = mItems.reduce((s, l) => s + Number(l.stock_adj_minor || 0), 0);
      const origPnlAdj = mItems.reduce((s, l) => s + Number(l.pnl_adj_minor || 0), 0);
      if (origStockAdj === 0 && origPnlAdj === 0) continue;

      const mat = await tx.queryOne('SELECT * FROM mm_materials WHERE id = ?', [materialId]);
      const currentQty = toNumber(mat?.stock_qty, 0);
      const currentValueMinor = Number(mat?.stock_value_minor || 0);

      const targetStockRev = -origStockAdj;
      let revStockAdj = 0;
      let unappliedStockRev = 0;

      if (targetStockRev !== 0) {
        if (currentQty > 0) {
          const stockRatio = Math.min(1, currentQty / totalQty);
          revStockAdj = Math.round(targetStockRev * stockRatio);
          if (revStockAdj < 0) {
            revStockAdj = -Math.min(Math.abs(revStockAdj), currentValueMinor);
          }
        }
        unappliedStockRev = targetStockRev - revStockAdj;
      }

      if (mat && revStockAdj !== 0) {
        const newValueMinor = Math.max(0, currentValueMinor + revStockAdj);
        const newMap =
          currentQty > 0 ? round2(newValueMinor / 100 / currentQty) : toNumber(mat.unit_price, 0);
        await tx.execute(
          'UPDATE mm_materials SET stock_value_minor = ?, unit_price = ? WHERE id = ?',
          [newValueMinor, newMap, materialId]
        );
      }

      revMaterialAdjs.push({
        material_id: materialId,
        code: mat?.code || String(materialId),
        stock_adj_minor: revStockAdj,
        orig_pnl_adj_minor: origPnlAdj,
        unapplied_stock_rev_minor: unappliedStockRev,
      });
    }

    let revFi = null;
    if (fiEnabled && inv.fi_document_id) {
      const fiLines = [];
      const totalMinor = Number(inv.total_minor || 0);
      const vatMinor = Number(inv.vat_minor || 0);
      if (totalMinor > 0) {
        fiLines.push({
          account_code: '320',
          debit_minor: totalMinor,
          credit_minor: 0,
          partner_type: inv.vendor_id ? 'VENDOR' : null,
          partner_id: inv.vendor_id || null,
          text: `MR8M ${inv.vendor_invoice_no}`,
        });
      }
      if (totalGrMinor > 0) {
        fiLines.push({
          account_code: '329',
          debit_minor: 0,
          credit_minor: totalGrMinor,
          partner_type: inv.vendor_id ? 'VENDOR' : null,
          partner_id: inv.vendor_id || null,
          text: `MR8M GR/IR ${inv.vendor_invoice_no}`,
        });
      }
      if (vatMinor > 0) {
        fiLines.push({
          account_code: '191',
          debit_minor: 0,
          credit_minor: vatMinor,
          text: `MR8M VAT ${inv.vendor_invoice_no}`,
        });
      }
      for (const adj of revMaterialAdjs) {
        if (adj.stock_adj_minor > 0) {
          fiLines.push({
            account_code: '153',
            debit_minor: adj.stock_adj_minor,
            credit_minor: 0,
            text: `MR8M var ${adj.code}`,
          });
        } else if (adj.stock_adj_minor < 0) {
          fiLines.push({
            account_code: '153',
            debit_minor: 0,
            credit_minor: Math.abs(adj.stock_adj_minor),
            text: `MR8M var ${adj.code}`,
          });
        }
        if (adj.orig_pnl_adj_minor > 0) {
          fiLines.push({
            account_code: '621',
            debit_minor: 0,
            credit_minor: adj.orig_pnl_adj_minor,
            text: `MR8M rev 621 ${adj.code}`,
          });
        } else if (adj.orig_pnl_adj_minor < 0) {
          fiLines.push({
            account_code: '649',
            debit_minor: Math.abs(adj.orig_pnl_adj_minor),
            credit_minor: 0,
            text: `MR8M rev 649 ${adj.code}`,
          });
        }
        if (adj.unapplied_stock_rev_minor > 0) {
          fiLines.push({
            account_code: '621',
            debit_minor: adj.unapplied_stock_rev_minor,
            credit_minor: 0,
            text: `MR8M unapplied stock var ${adj.code}`,
          });
        } else if (adj.unapplied_stock_rev_minor < 0) {
          fiLines.push({
            account_code: '621',
            debit_minor: 0,
            credit_minor: Math.abs(adj.unapplied_stock_rev_minor),
            text: `MR8M unapplied stock var ${adj.code}`,
          });
        }
      }

      if (fiLines.length >= 2) {
        const revDate = todayIsoDate();
        revFi = await postDocument(
          tx,
          {
            header: {
              doc_type: 'RV',
              posting_date: revDate,
              document_date: revDate,
              reference: inv.invoice_no,
              header_text: cleanReason,
              currency: inv.currency || config?.localization?.currency || 'TRY',
              source: 'REVERSAL',
              source_id: inv.invoice_no,
              reversal_of: inv.fi_document_id,
            },
            lines: fiLines,
          },
          user,
          config
        );
        await tx.execute('UPDATE fi_documents SET reversed_by = ? WHERE id = ?', [
          revFi.id,
          inv.fi_document_id,
        ]);
      }
    }

    await tx.execute(
      `UPDATE mm_vendor_invoices
       SET status = 'CANCELLED', reversal_fi_document_id = ?, cancelled_at = ?, cancel_reason = ?
       WHERE id = ?`,
      [revFi ? revFi.id : null, new Date().toISOString(), cleanReason, id]
    );

    const all = await listVendorInvoices(tx);
    return {
      invoice: all.find((x) => x.id === id),
      reversalFiDocument: revFi,
    };
  });
}
