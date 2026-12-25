import { logAudit, requireRole } from '../auth.mjs';
import {
  matchPath,
  parsePositiveInt,
  readJsonBody,
  requireModule,
  sendJson,
} from '../http-utils.mjs';
import {
  getDocumentById,
  getFinanceSummary,
  getTrialBalance,
  listAccounts,
  listDocuments,
  postDocument,
  reverseDocument,
} from '../services/ledger.mjs';
import {
  listOpenPayables,
  listOpenReceivables,
  listPayments,
  postIncomingPayment,
  postOutgoingPayment,
  reversePayment,
} from '../services/payments.mjs';

export async function handleFiRoutes({ req, res, method, pathname, url, db, config, user }) {
  if (!pathname.startsWith('/api/fi/')) return false;
  if (!requireModule(config, 'FI', res)) return true;
  if (method !== 'GET' && !requireRole(user, ['ADMIN', 'FI_USER'], res)) return true;

  // Legacy /api/fi/entries* removed permanently -> 404
  if (pathname === '/api/fi/entries' || pathname.startsWith('/api/fi/entries/')) {
    sendJson(res, 404, {
      error: 'NOT_FOUND',
      message: 'Legacy /api/fi/entries endpoint removed; use /api/fi/documents',
    });
    return true;
  }

  if (pathname === '/api/fi/accounts' && method === 'GET') {
    const items = await listAccounts(db, config);
    sendJson(res, 200, { items });
    return true;
  }

  if (pathname === '/api/fi/summary' && method === 'GET') {
    const summary = await getFinanceSummary(db, config);
    sendJson(res, 200, summary);
    return true;
  }

  if (pathname === '/api/fi/trial-balance' && method === 'GET') {
    const fyParam = url?.searchParams?.get('fiscal_year');
    const tb = await getTrialBalance(db, fyParam ? Number(fyParam) : undefined, config);
    sendJson(res, 200, tb);
    return true;
  }

  if (pathname === '/api/fi/documents' && method === 'GET') {
    const filters = {
      from: url?.searchParams?.get('from') || undefined,
      to: url?.searchParams?.get('to') || undefined,
      account: url?.searchParams?.get('account') || undefined,
    };
    const items = await listDocuments(db, filters, config);
    sendJson(res, 200, { items });
    return true;
  }

  if (pathname === '/api/fi/documents' && method === 'POST') {
    const body = await readJsonBody(req);
    const created = await postDocument(
      db,
      {
        header: {
          doc_type: body.doc_type || 'SA',
          posting_date: body.posting_date,
          document_date: body.document_date || body.posting_date,
          reference: body.reference || '',
          header_text: body.header_text || '',
          currency: body.currency || config?.localization?.currency || 'TRY',
          source: 'MANUAL',
        },
        lines: body.lines || [],
      },
      user,
      config
    );
    await logAudit(
      db,
      user,
      'CREATE',
      'fi_document',
      created.id,
      `${created.doc_no} (${created.doc_type}) ${created.total}`
    );
    sendJson(res, 201, { item: created });
    return true;
  }

  if (pathname === '/api/fi/payments' && method === 'GET') {
    const filters = {
      direction: url?.searchParams?.get('direction') || undefined,
      invoice_id: url?.searchParams?.get('invoice_id') || undefined,
    };
    const items = await listPayments(db, filters);
    sendJson(res, 200, { items });
    return true;
  }

  if (pathname === '/api/fi/open-receivables' && method === 'GET') {
    const items = await listOpenReceivables(db, config);
    sendJson(res, 200, { items });
    return true;
  }

  if (pathname === '/api/fi/open-payables' && method === 'GET') {
    const data = await listOpenPayables(db, config);
    sendJson(res, 200, data);
    return true;
  }

  if (pathname === '/api/fi/payments/outgoing' && method === 'POST') {
    const body = await readJsonBody(req);
    const result = await postOutgoingPayment(db, body, user, config);
    await logAudit(
      db,
      user,
      'F53_OUTGOING_PAYMENT',
      'fi_payment',
      result.payment.id,
      `${result.payment.payment_no} (${result.payment.invoice_no || 'LEGACY 320'}): ${result.payment.amount} (${result.payment.payment_account})`
    );
    sendJson(res, 201, { item: result.payment, ...result });
    return true;
  }

  if (pathname === '/api/fi/payments/incoming' && method === 'POST') {
    const body = await readJsonBody(req);
    const result = await postIncomingPayment(db, body, user, config);
    await logAudit(
      db,
      user,
      'F28_INCOMING_PAYMENT',
      'fi_payment',
      result.payment.id,
      `${result.payment.payment_no} for ${result.payment.invoice_no}: ${result.payment.amount} (${result.payment.payment_account})`
    );
    sendJson(res, 201, { item: result.payment, ...result });
    return true;
  }

  let params = matchPath(pathname, '/api/fi/payments/:id/reverse');
  if (params && method === 'POST') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const body = await readJsonBody(req);
    const result = await reversePayment(db, id, user, body.reason || '', config);
    await logAudit(
      db,
      user,
      'REVERSE_PAYMENT',
      'fi_payment',
      id,
      `${result.payment.payment_no} reversed${result.reversalFiDocument ? ` (FI RV ${result.reversalFiDocument.doc_no})` : ''}`
    );
    sendJson(res, 200, { item: result.payment, ...result });
    return true;
  }

  params = matchPath(pathname, '/api/fi/documents/:id/reverse');
  if (params && method === 'POST') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const existing = await db.queryOne(
      'SELECT id, source, doc_type FROM fi_documents WHERE id = ?',
      [id]
    );
    if (!existing) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    if (existing.source !== 'MANUAL' || ['DZ', 'KZ'].includes(existing.doc_type)) {
      sendJson(res, 409, {
        error: 'REVERSE_FROM_SOURCE_DOCUMENT',
        message: 'Reverse this document from its source transaction (F-28, VF11, MR8M, or MB51).',
        source: existing.source,
        doc_type: existing.doc_type,
      });
      return true;
    }
    const body = await readJsonBody(req);
    const reversal = await reverseDocument(db, id, user, body.reason || '', config);
    await logAudit(
      db,
      user,
      'REVERSE',
      'fi_document',
      reversal.id,
      `${reversal.doc_no} reverses #${id}`
    );
    sendJson(res, 201, { item: reversal });
    return true;
  }

  params = matchPath(pathname, '/api/fi/documents/:id');
  if (params && method === 'GET') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const item = await getDocumentById(db, id, config);
    if (!item) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    sendJson(res, 200, { item });
    return true;
  }

  sendJson(res, 404, { error: 'NOT_FOUND' });
  return true;
}
