import crypto from 'node:crypto';
import { round2, toNumber } from '../http-utils.mjs';

const UNIT_CODE_MAP = {
  ADET: 'C62',
  PCS: 'C62',
  EA: 'C62',
  KG: 'KGM',
  GR: 'GRM',
  LT: 'LTR',
  L: 'LTR',
  M: 'MTR',
  MT: 'MTR',
  M2: 'MTK',
  M3: 'MTQ',
  SET: 'SET',
  PK: 'PK',
};

export function escapeXml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function fmt2(n) {
  return round2(n).toFixed(2);
}

function detectTaxScheme(taxId) {
  const digits = String(taxId || '').replace(/\D/g, '');
  if (digits.length === 11) return 'TCKN';
  return 'VKN';
}

function mapUnitCode(unit) {
  const key = String(unit || 'ADET')
    .trim()
    .toUpperCase();
  return UNIT_CODE_MAP[key] || 'C62';
}

/**
 * Generates an unsigned UBL-TR 1.2 TEMELFATURA XML draft.
 * Must be signed (XAdES) and transmitted through a GIB-authorised integrator for legal issuance.
 */
export function buildInvoiceUblXml(invoice, company = {}, localization = {}) {
  const invoiceNo = String(invoice.invoice_no || '').trim();
  const uuid = invoice.uuid || crypto.randomUUID();
  const issueDate = String(invoice.issue_date || new Date().toISOString().slice(0, 10)).slice(
    0,
    10
  );
  const issueTime =
    String(invoice.created_at || new Date().toISOString()).slice(11, 19) || '12:00:00';
  const currency = String(invoice.currency || localization.currency || 'TRY').toUpperCase();
  const vatRate = toNumber(invoice.vat_rate ?? localization.vatRate, 20);

  const rawItems =
    Array.isArray(invoice.items) && invoice.items.length > 0
      ? invoice.items
      : [{ description: 'Item', qty: 1, unit_price: toNumber(invoice.subtotal, 0), unit: 'ADET' }];

  const lineEntries = rawItems.map((it, idx) => {
    const qty = toNumber(it.qty ?? it.quantity, 1);
    const unitPrice = round2(toNumber(it.unit_price ?? it.price, 0));
    const lineExt = round2(qty * unitPrice);
    const lineVat = round2(lineExt * (vatRate / 100));
    const unitCode = mapUnitCode(it.unit);
    return {
      id: idx + 1,
      description: String(it.description || it.name || `Item ${idx + 1}`),
      qty,
      unitCode,
      unitPrice,
      lineExt,
      lineVat,
    };
  });

  // Derive authoritative document totals aligned with invoice / FI DR entry
  const lineSum = round2(lineEntries.reduce((s, l) => s + l.lineExt, 0));
  const lineExtensionTotal =
    invoice.subtotal != null && Number.isFinite(Number(invoice.subtotal))
      ? round2(toNumber(invoice.subtotal, lineSum))
      : lineSum;
  const taxTotal =
    invoice.vat_amount != null && Number.isFinite(Number(invoice.vat_amount))
      ? round2(toNumber(invoice.vat_amount, 0))
      : round2(lineExtensionTotal * (vatRate / 100));
  const taxInclusiveTotal =
    invoice.total_amount != null && Number.isFinite(Number(invoice.total_amount))
      ? round2(toNumber(invoice.total_amount, lineExtensionTotal + taxTotal))
      : round2(lineExtensionTotal + taxTotal);

  // Reconcile any 0.01 rounding residue onto the final line so Σ(lineVat) === taxTotal
  const lineVatSum = round2(lineEntries.reduce((s, l) => s + l.lineVat, 0));
  const vatDiff = round2(taxTotal - lineVatSum);
  if (lineEntries.length > 0 && vatDiff !== 0) {
    const last = lineEntries[lineEntries.length - 1];
    last.lineVat = round2(Math.max(0, last.lineVat + vatDiff));
  }

  const supplierTaxId = String(company.taxId || '0000000000').replace(/\D/g, '') || '0000000000';
  const supplierScheme = detectTaxScheme(supplierTaxId);
  const supplierName = company.name || 'SAPForge ERP';

  const customerTaxId =
    String(invoice.customer_tax_id || '1111111111').replace(/\D/g, '') || '1111111111';
  const customerScheme = detectTaxScheme(customerTaxId);
  const customerName = invoice.customer_name || 'Customer';
  const customerAddr = invoice.customer_address || '';

  const linesXml = lineEntries
    .map(
      (l) => `  <cac:InvoiceLine>
    <cbc:ID>${l.id}</cbc:ID>
    <cbc:InvoicedQuantity unitCode="${escapeXml(l.unitCode)}">${escapeXml(fmt2(l.qty))}</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="${escapeXml(currency)}">${fmt2(l.lineExt)}</cbc:LineExtensionAmount>
    <cac:TaxTotal>
      <cbc:TaxAmount currencyID="${escapeXml(currency)}">${fmt2(l.lineVat)}</cbc:TaxAmount>
      <cac:TaxSubtotal>
        <cbc:TaxableAmount currencyID="${escapeXml(currency)}">${fmt2(l.lineExt)}</cbc:TaxableAmount>
        <cbc:TaxAmount currencyID="${escapeXml(currency)}">${fmt2(l.lineVat)}</cbc:TaxAmount>
        <cbc:Percent>${fmt2(vatRate)}</cbc:Percent>
        <cac:TaxCategory>
          <cac:TaxScheme>
            <cbc:Name>KDV</cbc:Name>
            <cbc:TaxTypeCode>0015</cbc:TaxTypeCode>
          </cac:TaxScheme>
        </cac:TaxCategory>
      </cac:TaxSubtotal>
    </cac:TaxTotal>
    <cac:Item>
      <cbc:Name>${escapeXml(l.description)}</cbc:Name>
    </cac:Item>
    <cac:Price>
      <cbc:PriceAmount currencyID="${escapeXml(currency)}">${fmt2(l.unitPrice)}</cbc:PriceAmount>
    </cac:Price>
  </cac:InvoiceLine>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<!--
  SAPForge e-Fatura UBL-TR 1.2 DRAFT (UNSIGNED)
  This document is an unsigned draft generated for integration/preview purposes only.
  It MUST be digitally signed (XAdES) and transmitted via a GIB-authorised special integrator
  before it has any legal validity as an e-Fatura. No XSLT stylesheet is attached.
-->
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
         xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
         xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:UBLVersionID>2.1</cbc:UBLVersionID>
  <cbc:CustomizationID>TR1.2</cbc:CustomizationID>
  <cbc:ProfileID>TEMELFATURA</cbc:ProfileID>
  <cbc:ID>${escapeXml(invoiceNo)}</cbc:ID>
  <cbc:CopyIndicator>false</cbc:CopyIndicator>
  <cbc:UUID>${escapeXml(uuid)}</cbc:UUID>
  <cbc:IssueDate>${escapeXml(issueDate)}</cbc:IssueDate>
  <cbc:IssueTime>${escapeXml(issueTime)}</cbc:IssueTime>
  <cbc:InvoiceTypeCode>SATIS</cbc:InvoiceTypeCode>
  <cbc:DocumentCurrencyCode>${escapeXml(currency)}</cbc:DocumentCurrencyCode>
  <cbc:LineCountNumeric>${lineEntries.length}</cbc:LineCountNumeric>
  <cac:AccountingSupplierParty>
    <cac:Party>
      <cac:PartyIdentification>
        <cbc:ID schemeID="${supplierScheme}">${escapeXml(supplierTaxId)}</cbc:ID>
      </cac:PartyIdentification>
      <cac:PartyName>
        <cbc:Name>${escapeXml(supplierName)}</cbc:Name>
      </cac:PartyName>
    </cac:Party>
  </cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty>
    <cac:Party>
      <cac:PartyIdentification>
        <cbc:ID schemeID="${customerScheme}">${escapeXml(customerTaxId)}</cbc:ID>
      </cac:PartyIdentification>
      <cac:PartyName>
        <cbc:Name>${escapeXml(customerName)}</cbc:Name>
      </cac:PartyName>${
        customerAddr
          ? `
      <cac:PostalAddress>
        <cbc:StreetName>${escapeXml(customerAddr)}</cbc:StreetName>
        <cac:Country>
          <cbc:Name>Türkiye</cbc:Name>
        </cac:Country>
      </cac:PostalAddress>`
          : ''
      }
    </cac:Party>
  </cac:AccountingCustomerParty>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="${escapeXml(currency)}">${fmt2(taxTotal)}</cbc:TaxAmount>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="${escapeXml(currency)}">${fmt2(lineExtensionTotal)}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="${escapeXml(currency)}">${fmt2(taxTotal)}</cbc:TaxAmount>
      <cbc:Percent>${fmt2(vatRate)}</cbc:Percent>
      <cac:TaxCategory>
        <cac:TaxScheme>
          <cbc:Name>KDV</cbc:Name>
          <cbc:TaxTypeCode>0015</cbc:TaxTypeCode>
        </cac:TaxScheme>
      </cac:TaxCategory>
    </cac:TaxSubtotal>
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="${escapeXml(currency)}">${fmt2(lineExtensionTotal)}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="${escapeXml(currency)}">${fmt2(lineExtensionTotal)}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="${escapeXml(currency)}">${fmt2(taxInclusiveTotal)}</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="${escapeXml(currency)}">${fmt2(taxInclusiveTotal)}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
${linesXml}
</Invoice>
`;
}
