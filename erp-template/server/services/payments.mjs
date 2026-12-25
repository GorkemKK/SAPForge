import {
  httpError,
  isModuleEnabled,
  sanitizeText,
  todayIsoDate,
  toNumber,
} from '../http-utils.mjs';
import { fromMinor, postDocument, reverseDocument, toMinor } from './ledger.mjs';
import { nextNumber } from './number-range.mjs';

const VALID_PAYMENT_ACCOUNTS = new Set(['100', '102']);

export function computeInvoicePaymentState(row) {
  const totalMinor = toMinor(row?.total_amount ?? 0);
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
    total_minor: totalMinor,
    paid_minor: paidMinor,
    paid_amount: fromMinor(paidMinor),
    remaining_minor: remainingMinor,
    remaining_amount: fromMinor(remainingMinor),
    payment_status: paymentStatus,
  };
}

function formatPayment(row, fiDocMap = new Map()) {
  if (!row) return null;
  return {
    id: row.id,
    payment_no: row.payment_no,
    direction: row.direction,
    invoice_id: row.invoice_id ?? null,
    invoice_no: row.invoice_no || '',
    partner_type: row.partner_type,
    partner_id: row.partner_id ?? null,
    partner_name: row.partner_name || '',
    payment_date: row.payment_date,
    payment_account: row.payment_account,
    amount_minor: Number(row.amount_minor || 0),
    amount: fromMinor(row.amount_minor),
    currency: row.currency || 'TRY',
    reference: row.reference || '',
    note: row.note || '',
    status: row.status,
    fi_document_id: row.fi_document_id ?? null,
    fi_document_no: row.fi_document_id ? fiDocMap.get(row.fi_document_id) || null : null,
    reversal_fi_document_id: row.reversal_fi_document_id ?? null,
    reversal_fi_document_no: row.reversal_fi_document_id
      ? fiDocMap.get(row.reversal_fi_document_id) || null
      : null,
    reversed_at: row.reversed_at || null,
    reverse_reason: row.reverse_reason || '',
    created_by: row.created_by || '',
    created_at: row.created_at,
  };
}

export async function listOpenReceivables(db, config = {}) {
  if (!isModuleEnabled(config, 'SD')) return [];
  const rows = await db.queryAll(
    `SELECT * FROM sd_invoices WHERE status = 'ISSUED' ORDER BY issue_date DESC, id DESC`
  );
  return rows
    .map((r) => {
      const state = computeInvoicePaymentState(r);
      return {
        id: r.id,
        invoice_no: r.invoice_no,
        order_id: r.order_id ?? null,
        order_no: r.order_no || '',
        customer_id: r.customer_id ?? null,
        customer_name: r.customer_name || '',
        issue_date: r.issue_date,
        currency: r.currency || config?.localization?.currency || 'TRY',
        total_amount: toNumber(r.total_amount, 0),
        status: r.status,
        ...state,
      };
    })
    .filter((r) => r.remaining_minor > 0);
}

export async function listPayments(db, filters = {}) {
  const conditions = [];
  const params = [];
  if (filters.direction) {
    conditions.push('direction = ?');
    params.push(String(filters.direction).toUpperCase());
  }
  if (filters.invoice_id) {
    conditions.push('invoice_id = ?');
    params.push(Number(filters.invoice_id));
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = await db.queryAll(`SELECT * FROM fi_payments ${where} ORDER BY id DESC`, params);
  if (rows.length === 0) return [];

  const fiIds = Array.from(
    new Set(
      rows.flatMap((r) => [r.fi_document_id, r.reversal_fi_document_id]).filter((id) => id != null)
    )
  );
  const fiDocMap = new Map();
  if (fiIds.length > 0) {
    const placeholders = fiIds.map(() => '?').join(',');
    const docs = await db.queryAll(
      `SELECT id, doc_no FROM fi_documents WHERE id IN (${placeholders})`,
      fiIds
    );
    for (const d of docs) fiDocMap.set(d.id, d.doc_no);
  }
  return rows.map((r) => formatPayment(r, fiDocMap));
}

export async function postIncomingPayment(db, payload = {}, user = null, config = {}) {
  if (!isModuleEnabled(config, 'SD')) {
    throw httpError(403, 'MODULE_DISABLED', 'SD module must be enabled for customer payments');
  }
  const invoiceId = Number(payload.invoice_id);
  if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
    throw httpError(422, 'INVALID_INVOICE_ID', 'Valid invoice_id is required');
  }
  const paymentAccount = String(payload.payment_account || '102').trim();
  if (!VALID_PAYMENT_ACCOUNTS.has(paymentAccount)) {
    throw httpError(
      422,
      'INVALID_PAYMENT_ACCOUNT',
      'payment_account must be 100 (Cash) or 102 (Banks)'
    );
  }
  const payMinor =
    payload.amount_minor != null
      ? Math.round(Number(payload.amount_minor))
      : toMinor(payload.amount);
  if (!Number.isInteger(payMinor) || payMinor <= 0) {
    throw httpError(422, 'INVALID_AMOUNT', 'Payment amount must be greater than zero');
  }

  const paymentDate = /^\d{4}-\d{2}-\d{2}/.test(String(payload.payment_date || ''))
    ? String(payload.payment_date).slice(0, 10)
    : todayIsoDate();
  const fiscalYear = Number(paymentDate.slice(0, 4));
  const reference = sanitizeText(payload.reference || '', 100);
  const note = sanitizeText(payload.note || '', 300);

  return db.transaction(async (tx) => {
    const inv = await tx.queryOne('SELECT * FROM sd_invoices WHERE id = ?', [invoiceId]);
    if (!inv) {
      throw httpError(404, 'NOT_FOUND', `Invoice ${invoiceId} not found`);
    }
    if (inv.status !== 'ISSUED') {
      throw httpError(
        409,
        'INVOICE_NOT_OPEN',
        `Invoice ${inv.invoice_no} is not open for payment (status: ${inv.status})`
      );
    }

    const totalMinor = toMinor(inv.total_amount);
    const alreadyPaidMinor = Math.max(0, Number(inv.paid_minor || 0));
    const remainingMinor = totalMinor - alreadyPaidMinor;
    if (payMinor > remainingMinor) {
      throw httpError(
        409,
        'OVERPAYMENT_NOT_ALLOWED',
        `Payment (${fromMinor(payMinor)}) exceeds remaining balance (${fromMinor(remainingMinor)})`,
        {
          remaining_minor: remainingMinor,
          requested_minor: payMinor,
        }
      );
    }

    const upd = await tx.execute(
      `UPDATE sd_invoices
       SET paid_minor = paid_minor + ?
       WHERE id = ? AND status = 'ISSUED' AND paid_minor = ?`,
      [payMinor, inv.id, alreadyPaidMinor]
    );
    if (Number(upd?.changes ?? 0) !== 1) {
      throw httpError(
        409,
        'CONCURRENT_PAYMENT_CONFLICT',
        'Invoice balance changed concurrently; please retry'
      );
    }

    const paymentNo = await nextNumber(tx, 'PAYMENT', fiscalYear);
    const currency = inv.currency || config?.localization?.currency || 'TRY';

    const fiDoc = await postDocument(
      tx,
      {
        header: {
          doc_type: 'DZ',
          posting_date: paymentDate,
          document_date: paymentDate,
          reference: reference || inv.invoice_no,
          header_text: note || `F-28 Incoming ${inv.invoice_no} - ${inv.customer_name}`,
          currency,
          source: 'FI_PAYMENT',
          source_id: paymentNo,
        },
        lines: [
          {
            account_code: paymentAccount,
            debit_minor: payMinor,
            credit_minor: 0,
            text: `${paymentNo} ${inv.invoice_no}`,
          },
          {
            account_code: '120',
            debit_minor: 0,
            credit_minor: payMinor,
            partner_type: inv.customer_id ? 'CUSTOMER' : null,
            partner_id: inv.customer_id || null,
            text: `${paymentNo} ${inv.invoice_no}`,
          },
        ],
      },
      user,
      config
    );

    const insert = await tx.execute(
      `INSERT INTO fi_payments (
        payment_no, direction, invoice_id, invoice_no, partner_type, partner_id, partner_name,
        payment_date, payment_account, amount_minor, currency, reference, note, status,
        fi_document_id, created_by, created_at
      ) VALUES (?, 'INCOMING', ?, ?, 'CUSTOMER', ?, ?, ?, ?, ?, ?, ?, ?, 'POSTED', ?, ?, ?)`,
      [
        paymentNo,
        inv.id,
        inv.invoice_no,
        inv.customer_id ?? null,
        inv.customer_name || '',
        paymentDate,
        paymentAccount,
        payMinor,
        currency,
        reference || inv.invoice_no,
        note,
        fiDoc.id,
        user?.name || 'System',
        new Date().toISOString(),
      ]
    );

    const created = await tx.queryOne('SELECT * FROM fi_payments WHERE id = ?', [insert.insertId]);
    const updatedInv = await tx.queryOne('SELECT * FROM sd_invoices WHERE id = ?', [inv.id]);
    const fiMap = new Map([[fiDoc.id, fiDoc.doc_no]]);

    return {
      payment: formatPayment(created, fiMap),
      fiDocument: fiDoc,
      invoice: {
        id: updatedInv.id,
        invoice_no: updatedInv.invoice_no,
        status: updatedInv.status,
        total_amount: toNumber(updatedInv.total_amount, 0),
        ...computeInvoicePaymentState(updatedInv),
      },
    };
  });
}

export async function reversePayment(db, paymentId, user = null, reason = '', config = {}) {
  const id = Number(paymentId);
  if (!Number.isInteger(id) || id <= 0) {
    throw httpError(400, 'INVALID_ID', 'Invalid payment id');
  }
  const cleanReason = sanitizeText(reason || '', 250);

  return db.transaction(async (tx) => {
    const payment = await tx.queryOne('SELECT * FROM fi_payments WHERE id = ?', [id]);
    if (!payment) {
      throw httpError(404, 'NOT_FOUND', `Payment ${id} not found`);
    }
    if (payment.status === 'REVERSED') {
      throw httpError(409, 'ALREADY_REVERSED', `Payment ${payment.payment_no} is already reversed`);
    }

    let revFi = null;
    if (payment.fi_document_id) {
      revFi = await reverseDocument(
        tx,
        payment.fi_document_id,
        user,
        cleanReason || `Reverse ${payment.payment_no}`,
        config
      );
    }

    const now = new Date().toISOString();
    await tx.execute(
      `UPDATE fi_payments
       SET status = 'REVERSED', reversal_fi_document_id = ?, reversed_at = ?, reverse_reason = ?
       WHERE id = ?`,
      [revFi ? revFi.id : null, now, cleanReason, id]
    );

    let updatedInvoice = null;
    if (payment.direction === 'INCOMING' && payment.invoice_id) {
      const inv = await tx.queryOne('SELECT * FROM sd_invoices WHERE id = ?', [payment.invoice_id]);
      if (inv) {
        const nextPaid = Math.max(
          0,
          Number(inv.paid_minor || 0) - Number(payment.amount_minor || 0)
        );
        await tx.execute('UPDATE sd_invoices SET paid_minor = ? WHERE id = ?', [nextPaid, inv.id]);
        const freshInv = await tx.queryOne('SELECT * FROM sd_invoices WHERE id = ?', [inv.id]);
        updatedInvoice = {
          id: freshInv.id,
          invoice_no: freshInv.invoice_no,
          status: freshInv.status,
          total_amount: toNumber(freshInv.total_amount, 0),
          ...computeInvoicePaymentState(freshInv),
        };
      }
    }

    const updated = await tx.queryOne('SELECT * FROM fi_payments WHERE id = ?', [id]);
    const fiMap = new Map();
    if (payment.fi_document_id) {
      const origDoc = await tx.queryOne('SELECT id, doc_no FROM fi_documents WHERE id = ?', [
        payment.fi_document_id,
      ]);
      if (origDoc) fiMap.set(origDoc.id, origDoc.doc_no);
    }
    if (revFi) fiMap.set(revFi.id, revFi.doc_no);

    return {
      payment: formatPayment(updated, fiMap),
      reversalFiDocument: revFi,
      invoice: updatedInvoice,
    };
  });
}
