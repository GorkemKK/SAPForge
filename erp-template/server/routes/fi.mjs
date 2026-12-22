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

  let params = matchPath(pathname, '/api/fi/documents/:id/reverse');
  if (params && method === 'POST') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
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
