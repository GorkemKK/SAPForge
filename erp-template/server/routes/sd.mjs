import crypto from 'node:crypto';
import { logAudit, requireRole } from '../auth.mjs';
import {
  isModuleEnabled,
  isUniqueError,
  matchPath,
  parsePositiveInt,
  readJsonBody,
  requireModule,
  round2,
  safeJsonParse,
  sanitizeText,
  sendJson,
  todayIsoDate,
  toNumber,
} from '../http-utils.mjs';
import { recordChanges } from '../services/change-documents.mjs';
import { sendInvoiceToIntegrator } from '../services/einvoice-integrator.mjs';
import { buildInvoiceUblXml } from '../services/einvoice-ubl.mjs';
import { cancelMaterialDocument, postMaterialDocument } from '../services/inventory.mjs';
import { postDocument, reverseDocument, toMinor } from '../services/ledger.mjs';
import { nextNumber } from '../services/number-range.mjs';
import { computeInvoicePaymentState } from '../services/payments.mjs';

const VALID_ORDER_STATUSES = ['DRAFT', 'CONFIRMED', 'SHIPPED', 'INVOICED', 'CANCELLED'];
const ALLOWED_ORDER_TRANSITIONS = {
  DRAFT: ['CONFIRMED', 'SHIPPED', 'INVOICED', 'CANCELLED'],
  CONFIRMED: ['SHIPPED', 'INVOICED', 'CANCELLED', 'DRAFT'],
  SHIPPED: ['INVOICED'],
  CANCELLED: ['DRAFT'],
};

const CUSTOMER_CHANGE_FIELDS = [
  'code',
  'name',
  'contact_name',
  'email',
  'phone',
  'tax_id',
  'address',
  'custom_fields',
];

function formatCustomer(row) {
  if (!row) return null;
  return {
    ...row,
    custom_fields: safeJsonParse(row.custom_fields, {}),
  };
}

function formatOrder(row) {
  if (!row) return null;
  return {
    ...row,
    items: safeJsonParse(row.items_json, []),
    subtotal: toNumber(row.subtotal, 0),
    vat_rate: toNumber(row.vat_rate, 0),
    vat_amount: toNumber(row.vat_amount, 0),
    total_amount: toNumber(row.total_amount, 0),
  };
}

function formatInvoice(row) {
  if (!row) return null;
  return {
    ...row,
    items: safeJsonParse(row.items_json, []),
    subtotal: toNumber(row.subtotal, 0),
    vat_rate: toNumber(row.vat_rate, 0),
    vat_amount: toNumber(row.vat_amount, 0),
    total_amount: toNumber(row.total_amount, 0),
    ...computeInvoicePaymentState(row),
  };
}

export async function handleSdRoutes({ req, res, method, pathname, db, config, user }) {
  if (!pathname.startsWith('/api/sd/')) return false;
  if (!requireModule(config, 'SD', res)) return true;
  if (method !== 'GET' && !requireRole(user, ['ADMIN', 'SD_USER'], res)) return true;

  const defaultVatRate = toNumber(config?.localization?.vatRate, 20);
  const defaultCurrency = config?.localization?.currency || 'TRY';
  const companySlug = config?.company?.slug || 'erp';

  // --- Customers (XD01) ---
  if (pathname === '/api/sd/customers' && method === 'GET') {
    const rows = await db.queryAll('SELECT * FROM sd_customers ORDER BY id DESC');
    sendJson(res, 200, { items: rows.map(formatCustomer) });
    return true;
  }

  if (pathname === '/api/sd/customers' && method === 'POST') {
    const body = await readJsonBody(req);
    const code = sanitizeText(body.code, 60).toUpperCase();
    const name = sanitizeText(body.name, 200);
    if (!code || !name) {
      sendJson(res, 400, { error: 'VALIDATION_ERROR', message: 'code and name are required' });
      return true;
    }
    const cf =
      body.custom_fields && typeof body.custom_fields === 'object' ? body.custom_fields : {};

    try {
      const insert = await db.execute(
        `INSERT INTO sd_customers (code, name, contact_name, email, phone, tax_id, address, custom_fields, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          code,
          name,
          sanitizeText(body.contact_name || '', 150),
          sanitizeText(body.email || '', 150),
          sanitizeText(body.phone || '', 60),
          sanitizeText(body.tax_id || '', 60),
          sanitizeText(body.address || '', 300),
          JSON.stringify(cf),
          new Date().toISOString(),
        ]
      );
      const created = await db.queryOne('SELECT * FROM sd_customers WHERE id = ?', [
        insert.insertId,
      ]);
      await recordChanges(db, {
        objectClass: 'customer',
        objectId: insert.insertId,
        after: created,
        fields: CUSTOMER_CHANGE_FIELDS,
        changeType: 'I',
        user,
      });
      await logAudit(db, user, 'CREATE', 'sd_customer', insert.insertId, `${code} - ${name}`);
      sendJson(res, 201, { item: formatCustomer(created), ...formatCustomer(created) });
    } catch (err) {
      if (isUniqueError(err)) {
        sendJson(res, 409, { error: 'DUPLICATE_CODE', message: 'Customer code already exists' });
      } else {
        throw err;
      }
    }
    return true;
  }

  let params = matchPath(pathname, '/api/sd/customers/:id');
  if (params && method === 'PUT') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const existing = await db.queryOne('SELECT * FROM sd_customers WHERE id = ?', [id]);
    if (!existing) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    const body = await readJsonBody(req);
    const code = sanitizeText(body.code ?? existing.code, 60).toUpperCase();
    const name = sanitizeText(body.name ?? existing.name, 200);
    const existingCf = safeJsonParse(existing.custom_fields, {});
    const cf =
      body.custom_fields && typeof body.custom_fields === 'object'
        ? body.custom_fields
        : existingCf;

    try {
      await db.execute(
        `UPDATE sd_customers
         SET code = ?, name = ?, contact_name = ?, email = ?, phone = ?, tax_id = ?, address = ?, custom_fields = ?
         WHERE id = ?`,
        [
          code,
          name,
          sanitizeText(body.contact_name ?? existing.contact_name, 150),
          sanitizeText(body.email ?? existing.email, 150),
          sanitizeText(body.phone ?? existing.phone, 60),
          sanitizeText(body.tax_id ?? existing.tax_id, 60),
          sanitizeText(body.address ?? existing.address, 300),
          JSON.stringify(cf),
          id,
        ]
      );
      const updated = await db.queryOne('SELECT * FROM sd_customers WHERE id = ?', [id]);
      await recordChanges(db, {
        objectClass: 'customer',
        objectId: id,
        before: existing,
        after: updated,
        fields: CUSTOMER_CHANGE_FIELDS,
        changeType: 'U',
        user,
      });
      await logAudit(db, user, 'UPDATE', 'sd_customer', id, `${code} - ${name}`);
      sendJson(res, 200, { item: formatCustomer(updated), ...formatCustomer(updated) });
    } catch (err) {
      if (isUniqueError(err)) {
        sendJson(res, 409, { error: 'DUPLICATE_CODE', message: 'Customer code already exists' });
      } else {
        throw err;
      }
    }
    return true;
  }

  if (params && method === 'DELETE') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const existing = await db.queryOne('SELECT * FROM sd_customers WHERE id = ?', [id]);
    if (!existing) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    await db.execute('DELETE FROM sd_customers WHERE id = ?', [id]);
    await recordChanges(db, {
      objectClass: 'customer',
      objectId: id,
      before: existing,
      fields: ['code', 'name'],
      changeType: 'D',
      user,
    });
    await logAudit(db, user, 'DELETE', 'sd_customer', id, `${existing.code} - ${existing.name}`);
    sendJson(res, 200, { deleted: true, id });
    return true;
  }

  // --- Sales Orders (VA01) ---
  if (pathname === '/api/sd/orders' && method === 'GET') {
    const rows = await db.queryAll('SELECT * FROM sd_orders ORDER BY id DESC');
    sendJson(res, 200, { items: rows.map(formatOrder) });
    return true;
  }

  if (pathname === '/api/sd/orders' && method === 'POST') {
    const body = await readJsonBody(req);
    const customerId = parsePositiveInt(body.customer_id);
    let customerName = sanitizeText(body.customer_name || '', 200);
    if (customerId) {
      const cust = await db.queryOne('SELECT name FROM sd_customers WHERE id = ?', [customerId]);
      if (cust) customerName = cust.name;
    }
    if (!customerName) {
      sendJson(res, 400, {
        error: 'VALIDATION_ERROR',
        message: 'customer_id or customer_name is required',
      });
      return true;
    }

    let items = [];
    if (Array.isArray(body.items) && body.items.length > 0) {
      for (const it of body.items) {
        const q = Number(it.qty ?? it.quantity ?? 1);
        if (!Number.isFinite(q) || q <= 0) {
          sendJson(res, 422, {
            error: 'VALIDATION_ERROR',
            message: 'Each order item qty must be a positive number',
          });
          return true;
        }
      }
      items = body.items.map((it) => {
        const matId = parsePositiveInt(it.material_id);
        return {
          ...(matId ? { material_id: matId } : {}),
          description: sanitizeText(it.description || it.name || 'Item', 200),
          qty: Number(it.qty ?? it.quantity ?? 1),
          unit: sanitizeText(it.unit || 'ADET', 20).toUpperCase(),
          unit_price: Math.max(0, round2(toNumber(it.unit_price ?? it.price, 0))),
        };
      });
    } else if (body.subtotal != null) {
      items = [
        {
          description: sanitizeText(body.description || 'Sales Line Item', 200),
          qty: 1,
          unit: 'ADET',
          unit_price: Math.max(0, round2(toNumber(body.subtotal, 0))),
        },
      ];
    } else {
      sendJson(res, 400, {
        error: 'VALIDATION_ERROR',
        message: 'items array or subtotal is required',
      });
      return true;
    }

    const subtotal = round2(items.reduce((sum, it) => sum + it.qty * it.unit_price, 0));
    const vatRate =
      body.vat_rate != null ? Math.max(0, toNumber(body.vat_rate, defaultVatRate)) : defaultVatRate;
    const vatAmount = round2(subtotal * (vatRate / 100));
    const totalAmount = round2(subtotal + vatAmount);

    const orderNo = body.order_no ? sanitizeText(body.order_no, 60) : await nextNumber(db, 'SO', 0);

    try {
      const insert = await db.execute(
        `INSERT INTO sd_orders (order_no, customer_id, customer_name, items_json, subtotal, vat_rate, vat_amount, total_amount, status, order_date, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?)`,
        [
          orderNo,
          customerId,
          customerName,
          JSON.stringify(items),
          subtotal,
          vatRate,
          vatAmount,
          totalAmount,
          sanitizeText(body.order_date || todayIsoDate(), 30),
          sanitizeText(body.note || '', 300),
          new Date().toISOString(),
        ]
      );
      const created = await db.queryOne('SELECT * FROM sd_orders WHERE id = ?', [insert.insertId]);
      await logAudit(
        db,
        user,
        'CREATE',
        'sd_order',
        insert.insertId,
        `${orderNo} (${customerName}) - ${totalAmount}`
      );
      sendJson(res, 201, { item: formatOrder(created), ...formatOrder(created) });
    } catch (err) {
      if (isUniqueError(err)) {
        sendJson(res, 409, { error: 'DUPLICATE_ORDER_NO', message: 'Order number already exists' });
      } else {
        throw err;
      }
    }
    return true;
  }

  params = matchPath(pathname, '/api/sd/orders/:id');
  if (params && method === 'PUT') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const existing = await db.queryOne('SELECT * FROM sd_orders WHERE id = ?', [id]);
    if (!existing) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    if (!['DRAFT', 'CONFIRMED'].includes(existing.status)) {
      sendJson(res, 409, {
        error: 'INVALID_STATUS_TRANSITION',
        message: 'Only DRAFT or CONFIRMED sales orders can be edited',
      });
      return true;
    }
    const body = await readJsonBody(req);
    const customerId =
      body.customer_id !== undefined ? parsePositiveInt(body.customer_id) : existing.customer_id;
    let customerName = sanitizeText(body.customer_name ?? existing.customer_name, 200);
    if (customerId && body.customer_name === undefined) {
      const cust = await db.queryOne('SELECT name FROM sd_customers WHERE id = ?', [customerId]);
      if (cust) customerName = cust.name;
    }
    let items = safeJsonParse(existing.items_json, []);
    if (Array.isArray(body.items) && body.items.length > 0) {
      for (const it of body.items) {
        const q = Number(it.qty ?? it.quantity ?? 1);
        if (!Number.isFinite(q) || q <= 0) {
          sendJson(res, 422, {
            error: 'VALIDATION_ERROR',
            message: 'Each order item qty must be a positive number',
          });
          return true;
        }
      }
      items = body.items.map((it) => {
        const matId = parsePositiveInt(it.material_id);
        return {
          ...(matId ? { material_id: matId } : {}),
          description: sanitizeText(it.description || it.name || 'Item', 200),
          qty: Number(it.qty ?? it.quantity ?? 1),
          unit: sanitizeText(it.unit || 'ADET', 20).toUpperCase(),
          unit_price: Math.max(0, round2(toNumber(it.unit_price ?? it.price, 0))),
        };
      });
    }
    const subtotal = round2(items.reduce((sum, it) => sum + it.qty * it.unit_price, 0));
    const vatRate =
      body.vat_rate != null
        ? Math.max(0, toNumber(body.vat_rate, toNumber(existing.vat_rate, defaultVatRate)))
        : toNumber(existing.vat_rate, defaultVatRate);
    const vatAmount = round2(subtotal * (vatRate / 100));
    const totalAmount = round2(subtotal + vatAmount);

    await db.execute(
      `UPDATE sd_orders
       SET customer_id = ?, customer_name = ?, items_json = ?, subtotal = ?, vat_rate = ?,
           vat_amount = ?, total_amount = ?, order_date = ?, note = ?
       WHERE id = ?`,
      [
        customerId,
        customerName,
        JSON.stringify(items),
        subtotal,
        vatRate,
        vatAmount,
        totalAmount,
        sanitizeText(body.order_date ?? existing.order_date, 30),
        sanitizeText(body.note ?? existing.note, 300),
        id,
      ]
    );
    const updated = await db.queryOne('SELECT * FROM sd_orders WHERE id = ?', [id]);
    await logAudit(
      db,
      user,
      'UPDATE',
      'sd_order',
      id,
      `${updated.order_no} (${customerName}) - ${totalAmount}`
    );
    sendJson(res, 200, { item: formatOrder(updated), ...formatOrder(updated) });
    return true;
  }

  params = matchPath(pathname, '/api/sd/orders/:id/revert-shipment');
  if (params && method === 'POST') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const body = await readJsonBody(req);
    const reason = sanitizeText(body.reason || '', 250);

    const txRes = await db.transaction(async (tx) => {
      const order = await tx.queryOne('SELECT * FROM sd_orders WHERE id = ?', [id]);
      if (!order) return { errorStatus: 404, errorBody: { error: 'NOT_FOUND' } };
      if (order.status !== 'SHIPPED') {
        return {
          errorStatus: 409,
          errorBody: {
            error: 'INVALID_STATUS_TRANSITION',
            message: 'Only SHIPPED sales orders can revert shipment',
          },
        };
      }
      let reversalDoc = null;
      if (order.delivery_mat_doc_id) {
        reversalDoc = await cancelMaterialDocument(
          tx,
          order.delivery_mat_doc_id,
          user,
          reason || `Revert shipment for ${order.order_no}`,
          config
        );
      }
      await tx.execute(
        "UPDATE sd_orders SET status = 'CONFIRMED', delivery_mat_doc_id = NULL WHERE id = ?",
        [id]
      );
      const updated = await tx.queryOne('SELECT * FROM sd_orders WHERE id = ?', [id]);
      return { updated, reversalDoc };
    });

    if (txRes.errorStatus) {
      sendJson(res, txRes.errorStatus, txRes.errorBody);
      return true;
    }

    await logAudit(
      db,
      user,
      'REVERT_SHIPMENT',
      'sd_order',
      id,
      `${txRes.updated.order_no}: SHIPPED -> CONFIRMED${txRes.reversalDoc ? ` (602 ${txRes.reversalDoc.mat_doc_no})` : ''}`
    );
    const formatted = formatOrder(txRes.updated);
    sendJson(res, 200, {
      item: formatted,
      reversalDocument: txRes.reversalDoc,
      ...formatted,
    });
    return true;
  }

  params = matchPath(pathname, '/api/sd/orders/:id/status');
  if (params && method === 'PATCH') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const body = await readJsonBody(req);
    const nextStatus = String(body.status || '').toUpperCase();
    if (!VALID_ORDER_STATUSES.includes(nextStatus)) {
      sendJson(res, 400, { error: 'INVALID_STATUS', allowed: VALID_ORDER_STATUSES });
      return true;
    }

    const fiEnabled = isModuleEnabled(config, 'FI');
    const mmEnabled = isModuleEnabled(config, 'MM');

    const txRes = await db.transaction(async (tx) => {
      const order = await tx.queryOne('SELECT * FROM sd_orders WHERE id = ?', [id]);
      if (!order) return { errorStatus: 404, errorBody: { error: 'NOT_FOUND' } };

      if (order.status === 'INVOICED' && nextStatus !== 'INVOICED') {
        return {
          errorStatus: 409,
          errorBody: {
            error: 'USE_INVOICE_CANCEL',
            message:
              'INVOICED orders must be cancelled via VF11 (POST /api/sd/invoices/:id/cancel)',
          },
        };
      }
      if (order.status === 'SHIPPED' && nextStatus !== 'SHIPPED' && nextStatus !== 'INVOICED') {
        return {
          errorStatus: 409,
          errorBody: {
            error: 'USE_REVERT_ENDPOINT',
            message:
              'SHIPPED orders must revert shipment via POST /api/sd/orders/:id/revert-shipment',
          },
        };
      }
      if (order.status !== nextStatus) {
        const allowed = ALLOWED_ORDER_TRANSITIONS[order.status] || [];
        if (!allowed.includes(nextStatus)) {
          return {
            errorStatus: 409,
            errorBody: {
              error: 'INVALID_STATUS_TRANSITION',
              message: `Cannot transition order from ${order.status} to ${nextStatus}`,
            },
          };
        }
      }

      if (
        nextStatus === 'INVOICED' &&
        order.status !== 'SHIPPED' &&
        order.status !== 'INVOICED' &&
        mmEnabled
      ) {
        const orderItems = safeJsonParse(order.items_json, []);
        const hasStockedItem = orderItems.some((it) => Boolean(parsePositiveInt(it.material_id)));
        if (hasStockedItem) {
          return {
            errorStatus: 409,
            errorBody: {
              error: 'SHIPMENT_REQUIRED',
              message: 'Stocked sales orders must be SHIPPED (601 goods issue) before invoicing',
            },
          };
        }
      }

      let deliveryDoc = null;
      if (nextStatus === 'SHIPPED' && order.status !== 'SHIPPED' && mmEnabled) {
        const orderItems = safeJsonParse(order.items_json, []);
        const stockItems = [];
        for (const it of orderItems) {
          const matId = parsePositiveInt(it.material_id);
          if (!matId) continue;
          const mat = await tx.queryOne('SELECT id FROM mm_materials WHERE id = ?', [matId]);
          if (mat) {
            stockItems.push({
              material_id: mat.id,
              quantity: toNumber(it.qty ?? it.quantity, 1),
              storage_location: it.storage_location || '0001',
            });
          }
        }
        if (stockItems.length > 0) {
          deliveryDoc = await postMaterialDocument(
            tx,
            {
              movement_type: '601',
              reference: order.order_no,
              header_text: `Delivery GI for ${order.order_no}`,
              items: stockItems,
            },
            user,
            config
          );
        }
      }

      await tx.execute('UPDATE sd_orders SET status = ?, delivery_mat_doc_id = ? WHERE id = ?', [
        nextStatus,
        deliveryDoc ? deliveryDoc.id : (order.delivery_mat_doc_id ?? null),
        id,
      ]);

      let invoiceCreated = null;
      let fiDoc = null;

      if (nextStatus === 'INVOICED' && order.status !== 'INVOICED') {
        const existingInv = await tx.queryOne(
          "SELECT * FROM sd_invoices WHERE order_id = ? AND status = 'ISSUED'",
          [order.id]
        );
        if (!existingInv) {
          let custTaxId = '';
          let custAddr = '';
          if (order.customer_id) {
            const cust = await tx.queryOne(
              'SELECT tax_id, address FROM sd_customers WHERE id = ?',
              [order.customer_id]
            );
            if (cust) {
              custTaxId = cust.tax_id || '';
              custAddr = cust.address || '';
            }
          }

          const issueDate = todayIsoDate();
          const fiscalYear = Number(issueDate.slice(0, 4));
          const invoiceNo = await nextNumber(tx, 'INVOICE', fiscalYear, companySlug);
          const uuid = crypto.randomUUID();

          if (fiEnabled) {
            const netMinor = toMinor(order.subtotal);
            const vatMinor = toMinor(order.vat_amount);
            const grossMinor = netMinor + vatMinor;
            if (grossMinor > 0) {
              const lines = [
                {
                  account_code: '120',
                  debit_minor: grossMinor,
                  credit_minor: 0,
                  partner_type: order.customer_id ? 'CUSTOMER' : null,
                  partner_id: order.customer_id || null,
                  text: invoiceNo,
                },
                {
                  account_code: '600',
                  debit_minor: 0,
                  credit_minor: netMinor,
                  text: `${invoiceNo} - ${order.customer_name}`,
                },
              ];
              if (vatMinor > 0) {
                lines.push({
                  account_code: '391',
                  debit_minor: 0,
                  credit_minor: vatMinor,
                  text: `KDV ${invoiceNo}`,
                });
              }
              fiDoc = await postDocument(
                tx,
                {
                  header: {
                    doc_type: 'DR',
                    posting_date: issueDate,
                    document_date: issueDate,
                    reference: invoiceNo,
                    header_text: `Invoice ${invoiceNo} - ${order.customer_name}`,
                    currency: defaultCurrency,
                    source: 'SD_INVOICE',
                    source_id: invoiceNo,
                  },
                  lines,
                },
                user,
                config
              );
            }
          }

          const invInsert = await tx.execute(
            `INSERT INTO sd_invoices (
              invoice_no, uuid, order_id, order_no, customer_id, customer_name, customer_tax_id,
              customer_address, items_json, subtotal, vat_rate, vat_amount, total_amount,
              currency, issue_date, status, fi_document_id, einvoice_status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ISSUED', ?, 'DRAFT', ?)`,
            [
              invoiceNo,
              uuid,
              order.id,
              order.order_no,
              order.customer_id,
              order.customer_name,
              custTaxId,
              custAddr,
              order.items_json,
              order.subtotal,
              order.vat_rate,
              order.vat_amount,
              order.total_amount,
              defaultCurrency,
              issueDate,
              fiDoc ? fiDoc.id : null,
              new Date().toISOString(),
            ]
          );
          invoiceCreated = await tx.queryOne('SELECT * FROM sd_invoices WHERE id = ?', [
            invInsert.insertId,
          ]);
        }
      }

      const updated = await tx.queryOne('SELECT * FROM sd_orders WHERE id = ?', [id]);
      return { updated, prevStatus: order.status, invoiceCreated, fiDoc, deliveryDoc };
    });

    if (txRes.errorStatus) {
      sendJson(res, txRes.errorStatus, txRes.errorBody);
      return true;
    }

    await logAudit(
      db,
      user,
      'STATUS_CHANGE',
      'sd_order',
      id,
      `${txRes.updated.order_no}: ${txRes.prevStatus} -> ${nextStatus}${txRes.invoiceCreated ? ` (Invoice ${txRes.invoiceCreated.invoice_no})` : ''}${txRes.fiDoc ? ` (FI ${txRes.fiDoc.doc_no})` : ''}${txRes.deliveryDoc ? ` (601 ${txRes.deliveryDoc.mat_doc_no})` : ''}`
    );

    const formatted = formatOrder(txRes.updated);
    sendJson(res, 200, {
      item: formatted,
      invoice: txRes.invoiceCreated ? formatInvoice(txRes.invoiceCreated) : null,
      fiDocument: txRes.fiDoc,
      fiEntryCreated: Boolean(txRes.fiDoc),
      deliveryDocument: txRes.deliveryDoc,
      ...formatted,
    });
    return true;
  }

  // --- Invoices (VF01) & e-Fatura UBL-TR 1.2 ---
  if (pathname === '/api/sd/invoices' && method === 'GET') {
    const rows = await db.queryAll('SELECT * FROM sd_invoices ORDER BY id DESC');
    sendJson(res, 200, { items: rows.map(formatInvoice) });
    return true;
  }

  params = matchPath(pathname, '/api/sd/invoices/:id/cancel');
  if (params && method === 'POST') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const body = await readJsonBody(req);
    const reason = sanitizeText(body.reason || 'VF11 Invoice Cancel', 300);
    const fiEnabled = isModuleEnabled(config, 'FI');

    const txRes = await db.transaction(async (tx) => {
      const inv = await tx.queryOne('SELECT * FROM sd_invoices WHERE id = ?', [id]);
      if (!inv) return { errorStatus: 404, errorBody: { error: 'NOT_FOUND' } };
      if (inv.status === 'CANCELLED') {
        return {
          errorStatus: 409,
          errorBody: { error: 'ALREADY_CANCELLED', message: 'Invoice is already cancelled' },
        };
      }
      if (Number(inv.paid_minor || 0) > 0) {
        return {
          errorStatus: 409,
          errorBody: {
            error: 'INVOICE_HAS_PAYMENTS',
            message:
              'Cannot cancel invoice with posted payments; reverse customer payments in F-28 first',
          },
        };
      }

      let reversalFi = null;
      if (fiEnabled && inv.fi_document_id) {
        reversalFi = await reverseDocument(tx, inv.fi_document_id, user, reason, config);
      }

      const now = new Date().toISOString();
      await tx.execute(
        `UPDATE sd_invoices
         SET status = 'CANCELLED', einvoice_status = 'CANCELLED', reversal_fi_document_id = ?,
             cancelled_at = ?, cancel_reason = ?
         WHERE id = ?`,
        [reversalFi ? reversalFi.id : null, now, reason, id]
      );

      if (inv.order_id) {
        const order = await tx.queryOne(
          'SELECT id, delivery_mat_doc_id FROM sd_orders WHERE id = ?',
          [inv.order_id]
        );
        if (order) {
          const revertOrderStatus = order.delivery_mat_doc_id ? 'SHIPPED' : 'CONFIRMED';
          await tx.execute('UPDATE sd_orders SET status = ? WHERE id = ?', [
            revertOrderStatus,
            order.id,
          ]);
        }
      }

      const updated = await tx.queryOne('SELECT * FROM sd_invoices WHERE id = ?', [id]);
      return { updated, reversalFi };
    });

    if (txRes.errorStatus) {
      sendJson(res, txRes.errorStatus, txRes.errorBody);
      return true;
    }

    await logAudit(
      db,
      user,
      'VF11_CANCEL',
      'sd_invoice',
      id,
      `${txRes.updated.invoice_no} cancelled${txRes.reversalFi ? ` (FI RV ${txRes.reversalFi.doc_no})` : ''}`
    );
    const invFormatted = formatInvoice(txRes.updated);
    sendJson(res, 200, {
      item: invFormatted,
      reversalFiDocument: txRes.reversalFi,
      ...invFormatted,
    });
    return true;
  }

  params = matchPath(pathname, '/api/sd/invoices/:id/send-einvoice');
  if (params && method === 'POST') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const row = await db.queryOne('SELECT * FROM sd_invoices WHERE id = ?', [id]);
    if (!row) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    const invoice = formatInvoice(row);
    const result = await sendInvoiceToIntegrator(db, invoice, config, user);
    await logAudit(
      db,
      user,
      'SEND_EINVOICE',
      'sd_invoice',
      id,
      `${invoice.invoice_no} -> ${result.transmission.status} (${result.transmission.provider})`
    );
    sendJson(res, 200, result);
    return true;
  }

  params = matchPath(pathname, '/api/sd/invoices/:id/transmissions');
  if (params && method === 'GET') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const rows = await db.queryAll(
      'SELECT * FROM einvoice_transmissions WHERE invoice_id = ? ORDER BY id DESC',
      [id]
    );
    sendJson(res, 200, { items: rows });
    return true;
  }

  params = matchPath(pathname, '/api/sd/invoices/:id/ubl');
  if (params && method === 'GET') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const row = await db.queryOne('SELECT * FROM sd_invoices WHERE id = ?', [id]);
    if (!row) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    const invoice = formatInvoice(row);
    const xml = buildInvoiceUblXml(invoice, config?.company || {}, config?.localization || {});
    const safeFilename = String(invoice.invoice_no || `invoice-${id}`).replace(
      /[^a-zA-Z0-9_-]/g,
      ''
    );
    res.writeHead(200, {
      'Content-Type': 'application/xml; charset=utf-8',
      'Content-Disposition': `attachment; filename="${safeFilename}.xml"`,
      'Cache-Control': 'no-store',
    });
    res.end(xml);
    return true;
  }

  params = matchPath(pathname, '/api/sd/invoices/:id');
  if (params && method === 'GET') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const row = await db.queryOne('SELECT * FROM sd_invoices WHERE id = ?', [id]);
    if (!row) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    const inv = formatInvoice(row);
    sendJson(res, 200, { item: inv, ...inv });
    return true;
  }

  sendJson(res, 404, { error: 'NOT_FOUND' });
  return true;
}
