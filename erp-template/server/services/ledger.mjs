import { httpError, isModuleEnabled, round2, sanitizeText, todayIsoDate } from '../http-utils.mjs';
import { nextNumber } from './number-range.mjs';

export function toMinor(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100);
}

export function fromMinor(minor) {
  return Math.round(Number(minor || 0)) / 100;
}

export const DEFAULT_ACCOUNTS = [
  { code: '100', name_tr: 'Kasa', name_en: 'Cash', type: 'ASSET' },
  { code: '102', name_tr: 'Bankalar', name_en: 'Banks', type: 'ASSET' },
  { code: '120', name_tr: 'Alıcılar', name_en: 'Trade Receivables', type: 'ASSET' },
  { code: '150', name_tr: 'İlk Madde ve Malzeme', name_en: 'Raw Materials', type: 'ASSET' },
  { code: '153', name_tr: 'Ticari Mallar', name_en: 'Merchandise', type: 'ASSET' },
  { code: '191', name_tr: 'İndirilecek KDV', name_en: 'Deductible VAT', type: 'ASSET' },
  { code: '320', name_tr: 'Satıcılar', name_en: 'Trade Payables', type: 'LIABILITY' },
  {
    code: '329',
    name_tr: 'Mal Kabul / Fatura Mutabakat (GR/IR)',
    name_en: 'GR/IR Clearing',
    type: 'LIABILITY',
  },
  { code: '335', name_tr: 'Personele Borçlar', name_en: 'Due to Personnel', type: 'LIABILITY' },
  { code: '360', name_tr: 'Ödenecek Vergi ve Fonlar', name_en: 'Taxes Payable', type: 'LIABILITY' },
  { code: '391', name_tr: 'Hesaplanan KDV', name_en: 'Output VAT', type: 'LIABILITY' },
  { code: '500', name_tr: 'Sermaye', name_en: 'Share Capital', type: 'EQUITY' },
  { code: '600', name_tr: 'Yurt İçi Satışlar', name_en: 'Domestic Sales', type: 'REVENUE' },
  { code: '610', name_tr: 'Satıştan İadeler', name_en: 'Sales Returns', type: 'REVENUE' },
  {
    code: '621',
    name_tr: 'Satılan Ticari Mallar Maliyeti',
    name_en: 'COGS',
    type: 'EXPENSE',
  },
  {
    code: '649',
    name_tr: 'Diğer Olağan Gelir ve Kârlar',
    name_en: 'Other Operating Income',
    type: 'REVENUE',
  },
  {
    code: '689',
    name_tr: 'Diğer Olağandışı Gider ve Zararlar',
    name_en: 'Other Extraordinary Losses',
    type: 'EXPENSE',
  },
  {
    code: '710',
    name_tr: 'Direkt İlk Madde ve Malzeme Giderleri',
    name_en: 'Direct Materials',
    type: 'EXPENSE',
  },
  { code: '720', name_tr: 'Direkt İşçilik Giderleri', name_en: 'Direct Labour', type: 'EXPENSE' },
  {
    code: '760',
    name_tr: 'Pazarlama Satış Dağıtım Giderleri',
    name_en: 'Selling Expenses',
    type: 'EXPENSE',
  },
  { code: '770', name_tr: 'Genel Yönetim Giderleri', name_en: 'G&A Expenses', type: 'EXPENSE' },
  { code: '780', name_tr: 'Finansman Giderleri', name_en: 'Finance Expenses', type: 'EXPENSE' },
];

export const VALID_DOC_TYPES = ['SA', 'DR', 'KR', 'WE', 'WA', 'RV', 'DZ', 'KZ'];

export async function seedAccounts(db) {
  for (const acc of DEFAULT_ACCOUNTS) {
    await db.execute(
      `INSERT INTO fi_accounts (code, name_tr, name_en, type, is_active)
       VALUES (?, ?, ?, ?, 1)
       ON CONFLICT (code) DO NOTHING`,
      [acc.code, acc.name_tr, acc.name_en, acc.type]
    );
  }
}

export async function listAccounts(db, config) {
  const isEn = config?.localization?.language === 'en';
  const rows = await db.queryAll(
    'SELECT code, name_tr, name_en, type, is_active FROM fi_accounts WHERE is_active = 1 ORDER BY code ASC'
  );
  return rows.map((r) => ({
    code: r.code,
    name: isEn ? r.name_en : r.name_tr,
    type: r.type,
  }));
}

function parseDateParts(dateStr) {
  const safe = /^\d{4}-\d{2}-\d{2}/.test(String(dateStr || ''))
    ? String(dateStr).slice(0, 10)
    : todayIsoDate();
  const fiscalYear = Number(safe.slice(0, 4));
  const period = Number(safe.slice(5, 7));
  return { date: safe, fiscalYear, period };
}

function localizeAccountName(acc, isEn) {
  if (!acc) return '';
  return isEn ? acc.name_en : acc.name_tr;
}

export async function getDocumentById(db, id, config) {
  const doc = await db.queryOne('SELECT * FROM fi_documents WHERE id = ?', [id]);
  if (!doc) return null;

  const isEn = config?.localization?.language === 'en';
  const accRows = await db.queryAll('SELECT code, name_tr, name_en FROM fi_accounts');
  const accMap = new Map(accRows.map((a) => [a.code, a]));

  const lineRows = await db.queryAll(
    'SELECT * FROM fi_lines WHERE document_id = ? ORDER BY line_no ASC',
    [doc.id]
  );

  let totalDebitMinor = 0;
  const lines = lineRows.map((l) => {
    const dm = Number(l.debit_minor || 0);
    const cm = Number(l.credit_minor || 0);
    totalDebitMinor += dm;
    return {
      line_no: Number(l.line_no),
      account_code: l.account_code,
      account_name: localizeAccountName(accMap.get(l.account_code), isEn),
      debit: fromMinor(dm),
      credit: fromMinor(cm),
      partner_type: l.partner_type || null,
      partner_id: l.partner_id ?? null,
      text: l.text || '',
    };
  });

  return {
    id: doc.id,
    doc_no: doc.doc_no,
    fiscal_year: Number(doc.fiscal_year),
    period: Number(doc.period),
    doc_type: doc.doc_type,
    posting_date: doc.posting_date,
    document_date: doc.document_date,
    reference: doc.reference || '',
    header_text: doc.header_text || '',
    currency: doc.currency || config?.localization?.currency || 'TRY',
    source: doc.source,
    source_id: doc.source_id || null,
    reversal_of: doc.reversal_of ?? null,
    reversed_by: doc.reversed_by ?? null,
    created_by: doc.created_by || '',
    created_at: doc.created_at,
    total: fromMinor(totalDebitMinor),
    lines,
  };
}

export async function listDocuments(db, filters = {}, config) {
  const conditions = [];
  const params = [];

  if (filters.from) {
    conditions.push('posting_date >= ?');
    params.push(String(filters.from).slice(0, 10));
  }
  if (filters.to) {
    conditions.push('posting_date <= ?');
    params.push(String(filters.to).slice(0, 10));
  }
  if (filters.account) {
    conditions.push(
      'EXISTS (SELECT 1 FROM fi_lines fl WHERE fl.document_id = fi_documents.id AND fl.account_code = ?)'
    );
    params.push(String(filters.account).trim());
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const docs = await db.queryAll(
    `SELECT * FROM fi_documents ${where} ORDER BY posting_date DESC, id DESC`,
    params
  );
  if (docs.length === 0) return [];

  const isEn = config?.localization?.language === 'en';
  const accRows = await db.queryAll('SELECT code, name_tr, name_en FROM fi_accounts');
  const accMap = new Map(accRows.map((a) => [a.code, a]));

  const docIds = docs.map((d) => d.id);
  const placeholders = docIds.map(() => '?').join(',');
  const allLines = await db.queryAll(
    `SELECT * FROM fi_lines WHERE document_id IN (${placeholders}) ORDER BY document_id ASC, line_no ASC`,
    docIds
  );

  const lineMap = new Map();
  for (const l of allLines) {
    if (!lineMap.has(l.document_id)) lineMap.set(l.document_id, []);
    lineMap.get(l.document_id).push(l);
  }

  return docs.map((doc) => {
    const rawLines = lineMap.get(doc.id) || [];
    let totalDebitMinor = 0;
    const lines = rawLines.map((l) => {
      const dm = Number(l.debit_minor || 0);
      const cm = Number(l.credit_minor || 0);
      totalDebitMinor += dm;
      return {
        line_no: Number(l.line_no),
        account_code: l.account_code,
        account_name: localizeAccountName(accMap.get(l.account_code), isEn),
        debit: fromMinor(dm),
        credit: fromMinor(cm),
        partner_type: l.partner_type || null,
        partner_id: l.partner_id ?? null,
        text: l.text || '',
      };
    });

    return {
      id: doc.id,
      doc_no: doc.doc_no,
      fiscal_year: Number(doc.fiscal_year),
      period: Number(doc.period),
      doc_type: doc.doc_type,
      posting_date: doc.posting_date,
      document_date: doc.document_date,
      reference: doc.reference || '',
      header_text: doc.header_text || '',
      currency: doc.currency || config?.localization?.currency || 'TRY',
      source: doc.source,
      source_id: doc.source_id || null,
      reversal_of: doc.reversal_of ?? null,
      reversed_by: doc.reversed_by ?? null,
      created_by: doc.created_by || '',
      created_at: doc.created_at,
      total: fromMinor(totalDebitMinor),
      lines,
    };
  });
}

function normalizeLineMinor(line) {
  const debitMinor =
    line.debit_minor != null ? Math.round(Number(line.debit_minor)) : toMinor(line.debit ?? 0);
  const creditMinor =
    line.credit_minor != null ? Math.round(Number(line.credit_minor)) : toMinor(line.credit ?? 0);
  return { debitMinor, creditMinor };
}

export async function postDocument(db, { header = {}, lines = [] }, user = null, config = {}) {
  if (!Array.isArray(lines) || lines.length < 2) {
    throw httpError(422, 'INVALID_LINES', 'At least 2 journal lines are required');
  }

  const docType = String(header.doc_type || 'SA').toUpperCase();
  if (!VALID_DOC_TYPES.includes(docType)) {
    throw httpError(422, 'INVALID_DOC_TYPE', `Invalid document type: ${docType}`);
  }

  const { date: postingDate, fiscalYear, period } = parseDateParts(header.posting_date);
  const documentDate = header.document_date
    ? parseDateParts(header.document_date).date
    : postingDate;

  const normalizedLines = [];
  let sumDebitMinor = 0;
  let sumCreditMinor = 0;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] || {};
    const accountCode = sanitizeText(raw.account_code, 20);
    if (!accountCode) {
      throw httpError(422, 'INVALID_ACCOUNT', `Line ${i + 1}: account_code is required`);
    }

    const { debitMinor, creditMinor } = normalizeLineMinor(raw);
    const hasDebit = Number.isInteger(debitMinor) && debitMinor > 0;
    const hasCredit = Number.isInteger(creditMinor) && creditMinor > 0;

    if (debitMinor < 0 || creditMinor < 0) {
      throw httpError(422, 'INVALID_AMOUNT', `Line ${i + 1}: amounts cannot be negative`);
    }
    if (hasDebit === hasCredit) {
      throw httpError(
        422,
        'INVALID_LINE_SIDE',
        `Line ${i + 1}: strictly one of debit or credit must be > 0`
      );
    }

    const partnerType = raw.partner_type ? String(raw.partner_type).toUpperCase() : null;
    if (partnerType && partnerType !== 'CUSTOMER' && partnerType !== 'VENDOR') {
      throw httpError(422, 'INVALID_PARTNER_TYPE', `Line ${i + 1}: invalid partner_type`);
    }

    sumDebitMinor += debitMinor;
    sumCreditMinor += creditMinor;
    normalizedLines.push({
      line_no: i + 1,
      account_code: accountCode,
      debit_minor: debitMinor,
      credit_minor: creditMinor,
      partner_type: partnerType,
      partner_id: raw.partner_id != null ? Number(raw.partner_id) : null,
      text: sanitizeText(raw.text || '', 250),
    });
  }

  if (sumDebitMinor !== sumCreditMinor || sumDebitMinor <= 0) {
    throw httpError(422, 'UNBALANCED_DOCUMENT', 'Document debit and credit totals must match', {
      debitTotal: fromMinor(sumDebitMinor),
      creditTotal: fromMinor(sumCreditMinor),
    });
  }

  return db.transaction(async (tx) => {
    // Validate every referenced account exists and is active
    const uniqueCodes = Array.from(new Set(normalizedLines.map((l) => l.account_code)));
    for (const code of uniqueCodes) {
      const acc = await tx.queryOne('SELECT code, is_active FROM fi_accounts WHERE code = ?', [
        code,
      ]);
      if (!acc || Number(acc.is_active) !== 1) {
        throw httpError(422, 'INVALID_ACCOUNT', `Unknown or inactive account: ${code}`, {
          account_code: code,
        });
      }
    }

    const docNo = await nextNumber(tx, 'FI_DOC', fiscalYear);
    const currency = header.currency || config?.localization?.currency || 'TRY';
    const source = [
      'MANUAL',
      'SD_INVOICE',
      'MM_GOODS_MOVEMENT',
      'MM_VENDOR_INVOICE',
      'FI_PAYMENT',
      'REVERSAL',
    ].includes(header.source)
      ? header.source
      : 'MANUAL';

    const insertRes = await tx.execute(
      `INSERT INTO fi_documents (
        doc_no, fiscal_year, period, doc_type, posting_date, document_date,
        reference, header_text, currency, source, source_id, reversal_of, reversed_by,
        created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
      [
        docNo,
        fiscalYear,
        period,
        docType,
        postingDate,
        documentDate,
        sanitizeText(header.reference || '', 100),
        sanitizeText(header.header_text || '', 300),
        currency,
        source,
        header.source_id != null ? String(header.source_id) : null,
        header.reversal_of != null ? Number(header.reversal_of) : null,
        user?.name || header.created_by || 'System',
        new Date().toISOString(),
      ]
    );

    const documentId = insertRes.insertId;
    for (const line of normalizedLines) {
      await tx.execute(
        `INSERT INTO fi_lines (document_id, line_no, account_code, debit_minor, credit_minor, partner_type, partner_id, text)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          documentId,
          line.line_no,
          line.account_code,
          line.debit_minor,
          line.credit_minor,
          line.partner_type,
          line.partner_id,
          line.text,
        ]
      );
    }

    return getDocumentById(tx, documentId, config);
  });
}

export async function reverseDocument(db, id, user = null, reason = '', config = {}) {
  return db.transaction(async (tx) => {
    const doc = await tx.queryOne('SELECT * FROM fi_documents WHERE id = ?', [id]);
    if (!doc) {
      throw httpError(404, 'DOCUMENT_NOT_FOUND', `FI document ${id} not found`);
    }
    if (doc.reversed_by != null || doc.reversal_of != null) {
      throw httpError(
        409,
        'ALREADY_REVERSED',
        `Document ${doc.doc_no} is already reversed or is a reversal`
      );
    }

    const lines = await tx.queryAll(
      'SELECT * FROM fi_lines WHERE document_id = ? ORDER BY line_no ASC',
      [doc.id]
    );

    const swappedLines = lines.map((l) => ({
      account_code: l.account_code,
      debit_minor: Number(l.credit_minor || 0),
      credit_minor: Number(l.debit_minor || 0),
      partner_type: l.partner_type || null,
      partner_id: l.partner_id ?? null,
      text: reason ? sanitizeText(reason, 250) : `Rev: ${doc.doc_no}`,
    }));

    const reversalDoc = await postDocument(
      tx,
      {
        header: {
          doc_type: 'RV',
          posting_date: todayIsoDate(),
          document_date: todayIsoDate(),
          reference: doc.doc_no,
          header_text: reason
            ? sanitizeText(`Reversal of ${doc.doc_no}: ${reason}`, 300)
            : `Reversal of ${doc.doc_no}`,
          currency: doc.currency,
          source: 'REVERSAL',
          source_id: doc.doc_no,
          reversal_of: doc.id,
        },
        lines: swappedLines,
      },
      user,
      config
    );

    await tx.execute('UPDATE fi_documents SET reversed_by = ? WHERE id = ?', [
      reversalDoc.id,
      doc.id,
    ]);

    return reversalDoc;
  });
}

export async function getTrialBalance(db, fiscalYear, config) {
  const fy =
    fiscalYear != null && Number.isInteger(Number(fiscalYear))
      ? Number(fiscalYear)
      : new Date().getFullYear();
  const isEn = config?.localization?.language === 'en';

  const accounts = await db.queryAll(
    'SELECT code, name_tr, name_en, type FROM fi_accounts ORDER BY code ASC'
  );
  const rows = await db.queryAll(
    `SELECT fl.account_code,
            SUM(fl.debit_minor) AS debit_minor,
            SUM(fl.credit_minor) AS credit_minor
     FROM fi_lines fl
     INNER JOIN fi_documents fd ON fd.id = fl.document_id
     WHERE fd.fiscal_year = ?
     GROUP BY fl.account_code`,
    [fy]
  );

  const aggMap = new Map(
    rows.map((r) => [
      r.account_code,
      {
        debitMinor: Number(r.debit_minor || 0),
        creditMinor: Number(r.credit_minor || 0),
      },
    ])
  );

  let totalDebitMinor = 0;
  let totalCreditMinor = 0;
  const items = [];

  for (const acc of accounts) {
    const agg = aggMap.get(acc.code) || { debitMinor: 0, creditMinor: 0 };
    if (agg.debitMinor === 0 && agg.creditMinor === 0) continue;
    totalDebitMinor += agg.debitMinor;
    totalCreditMinor += agg.creditMinor;
    items.push({
      account_code: acc.code,
      name: isEn ? acc.name_en : acc.name_tr,
      type: acc.type,
      debit: fromMinor(agg.debitMinor),
      credit: fromMinor(agg.creditMinor),
      balance: fromMinor(agg.debitMinor - agg.creditMinor),
    });
  }

  return {
    fiscalYear: fy,
    items,
    totals: {
      debit: fromMinor(totalDebitMinor),
      credit: fromMinor(totalCreditMinor),
    },
  };
}

export async function getFinanceSummary(db, config) {
  if (!isModuleEnabled(config, 'FI')) {
    return {
      totalIncome: 0,
      totalExpense: 0,
      netBalance: 0,
      totalVat: 0,
      byCategory: [],
      monthlySeries: [],
    };
  }

  const isEn = config?.localization?.language === 'en';
  const rows = await db.queryAll(
    `SELECT fd.posting_date,
            fa.code AS account_code,
            fa.name_tr,
            fa.name_en,
            fa.type AS account_type,
            fl.debit_minor,
            fl.credit_minor
     FROM fi_lines fl
     INNER JOIN fi_documents fd ON fd.id = fl.document_id
     INNER JOIN fi_accounts fa ON fa.code = fl.account_code
     ORDER BY fd.posting_date ASC`
  );

  let incomeMinor = 0;
  let expenseMinor = 0;
  let vatMinor = 0;
  const catMap = new Map();
  const monthMap = new Map();

  for (const r of rows) {
    const dm = Number(r.debit_minor || 0);
    const cm = Number(r.credit_minor || 0);
    const month = String(r.posting_date || '').slice(0, 7) || 'N/A';
    const label = `${r.account_code} ${isEn ? r.name_en : r.name_tr}`;

    if (r.account_code === '391') {
      vatMinor += cm - dm;
    }

    if (r.account_type === 'REVENUE') {
      const net = cm - dm;
      incomeMinor += net;
      const key = `INCOME::${r.account_code}`;
      if (!catMap.has(key)) catMap.set(key, { category: label, type: 'INCOME', amountMinor: 0 });
      catMap.get(key).amountMinor += net;

      if (!monthMap.has(month)) monthMap.set(month, { month, incomeMinor: 0, expenseMinor: 0 });
      monthMap.get(month).incomeMinor += net;
    } else if (r.account_type === 'EXPENSE') {
      const net = dm - cm;
      expenseMinor += net;
      const key = `EXPENSE::${r.account_code}`;
      if (!catMap.has(key)) catMap.set(key, { category: label, type: 'EXPENSE', amountMinor: 0 });
      catMap.get(key).amountMinor += net;

      if (!monthMap.has(month)) monthMap.set(month, { month, incomeMinor: 0, expenseMinor: 0 });
      monthMap.get(month).expenseMinor += net;
    }
  }

  return {
    totalIncome: fromMinor(incomeMinor),
    totalExpense: fromMinor(expenseMinor),
    netBalance: fromMinor(incomeMinor - expenseMinor),
    totalVat: fromMinor(vatMinor),
    byCategory: Array.from(catMap.values())
      .filter((c) => c.amountMinor !== 0)
      .map((c) => ({
        category: c.category,
        type: c.type,
        amount: round2(fromMinor(c.amountMinor)),
      })),
    monthlySeries: Array.from(monthMap.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((m) => ({
        month: m.month,
        income: fromMinor(m.incomeMinor),
        expense: fromMinor(m.expenseMinor),
        net: fromMinor(m.incomeMinor - m.expenseMinor),
      })),
  };
}
