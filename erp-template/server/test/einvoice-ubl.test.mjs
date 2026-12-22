import assert from 'node:assert/strict';
import test from 'node:test';
import { buildInvoiceUblXml } from '../services/einvoice-ubl.mjs';

test('einvoice-ubl: generates valid UBL-TR 1.2 TEMELFATURA XML with consistent totals and escaping', () => {
  const xml = buildInvoiceUblXml(
    {
      invoice_no: 'ANA2026000000001',
      uuid: '123e4567-e89b-12d3-a456-426614174000',
      issue_date: '2026-12-22',
      created_at: '2026-12-22T10:15:30.000Z',
      currency: 'TRY',
      vat_rate: 20,
      customer_name: 'A & B <Makine> "Ltd"',
      customer_tax_id: '12345678901',
      customer_address: 'İstanbul OSB',
      items: [
        { description: 'Valve <24V> & Sensor', qty: 2, unit: 'ADET', unit_price: 500.25 },
        { description: 'Steel Sheet', qty: 10, unit: 'KG', unit_price: 100 },
      ],
    },
    { name: 'Anadolu & Ege A.Ş.', taxId: '1234567890' },
    { currency: 'TRY', vatRate: 20 }
  );

  assert.ok(xml.includes('UNSIGNED'));
  assert.ok(xml.includes('<cbc:UBLVersionID>2.1</cbc:UBLVersionID>'));
  assert.ok(xml.includes('<cbc:CustomizationID>TR1.2</cbc:CustomizationID>'));
  assert.ok(xml.includes('<cbc:ProfileID>TEMELFATURA</cbc:ProfileID>'));
  assert.ok(xml.includes('<cbc:ID>ANA2026000000001</cbc:ID>'));
  assert.ok(xml.includes('<cbc:TaxTypeCode>0015</cbc:TaxTypeCode>'));
  assert.ok(xml.includes('schemeID="VKN"'));
  assert.ok(xml.includes('schemeID="TCKN"'));
  assert.ok(xml.includes('unitCode="C62"'));
  assert.ok(xml.includes('unitCode="KGM"'));
  assert.ok(xml.includes('A &amp; B &lt;Makine&gt; &quot;Ltd&quot;'));
  assert.ok(xml.includes('Valve &lt;24V&gt; &amp; Sensor'));
  assert.ok(xml.includes('Anadolu &amp; Ege A.Ş.'));
  // Line 1: 1000.50 + 200.10 VAT; Line 2: 1000.00 + 200.00 VAT
  assert.ok(
    xml.includes('<cbc:LineExtensionAmount currencyID="TRY">2000.50</cbc:LineExtensionAmount>')
  );
  assert.ok(xml.includes('<cbc:TaxAmount currencyID="TRY">400.10</cbc:TaxAmount>'));
  assert.ok(xml.includes('<cbc:PayableAmount currencyID="TRY">2400.60</cbc:PayableAmount>'));
});
