import crypto from 'node:crypto';
import { hashPassword } from '../auth.mjs';
import { isModuleEnabled, round2 } from '../http-utils.mjs';
import { postMaterialDocument, seedStorageLocations } from '../services/inventory.mjs';
import { postDocument, seedAccounts, toMinor } from '../services/ledger.mjs';
import { nextNumber } from '../services/number-range.mjs';

function daysAgoIso(days) {
  return new Date(Date.now() - days * 86400000).toISOString();
}

function daysAgoDate(days) {
  return daysAgoIso(days).slice(0, 10);
}

function monthsAgoDate(months, day = 15) {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - months);
  d.setDate(Math.min(day, 28));
  return d.toISOString().slice(0, 10);
}

async function tableCount(db, table) {
  const row = await db.queryOne(`SELECT COUNT(*) AS cnt FROM ${table}`);
  return Number(row?.cnt ?? 0);
}

async function seedUsers(db, config) {
  const users =
    Array.isArray(config?.users) && config.users.length > 0
      ? config.users
      : [
          {
            name: 'System Admin',
            email: 'admin@demo.erp',
            password: 'Admin123!',
            role: 'ADMIN',
            department: 'IT',
          },
        ];

  const mustChange = process.env.ERP_SANDBOX === '1' ? 0 : 1;

  for (const u of users) {
    const email = String(u.email || '')
      .trim()
      .toLowerCase();
    const hasPrehashed =
      typeof u.passwordHash === 'string' && /^scrypt\$[0-9a-f]+\$[0-9a-f]+$/i.test(u.passwordHash);
    if (!email || (!hasPrehashed && !u.password)) continue;
    const existing = await db.queryOne('SELECT id FROM users WHERE email = ?', [email]);
    if (existing) continue;
    const passwordHash = hasPrehashed ? u.passwordHash : hashPassword(u.password);
    await db.execute(
      `INSERT INTO users (name, email, password_hash, role, department, must_change_password, failed_attempts, locked_until, password_changed_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, NULL, NULL, ?)`,
      [
        u.name || email.split('@')[0],
        email,
        passwordHash,
        u.role || 'VIEWER',
        u.department || '',
        mustChange,
        new Date().toISOString(),
      ]
    );
  }
}

async function seedMM(db, config, isTr) {
  await seedStorageLocations(db);
  if ((await tableCount(db, 'mm_materials')) > 0) return;

  const materials = isTr
    ? [
        [
          'MAT-1001',
          'Paslanmaz Çelik Sac 2mm',
          'Hammadde',
          'KG',
          420,
          100,
          145,
          '0001',
          { oem_code: 'ST-304-2MM', quality_grade: 'A - Birinci Sınıf' },
        ],
        [
          'MAT-1002',
          'Hidrolik Valf 24V',
          'Yedek Parça',
          'ADET',
          12,
          20,
          1850,
          '0001',
          { oem_code: 'HV-24-PRO', quality_grade: 'A - Birinci Sınıf' },
        ],
        [
          'MAT-1003',
          'Rulman SKF 6205',
          'Mekanik',
          'ADET',
          95,
          30,
          320,
          '0002',
          { oem_code: 'SKF-6205-2RS', quality_grade: 'A - Birinci Sınıf' },
        ],
        [
          'MAT-1004',
          'Endüstriyel Boya RAL 7035',
          'Sarf',
          'LT',
          8,
          25,
          410,
          '0002',
          { oem_code: 'RAL7035-IND', quality_grade: 'B - Standart' },
        ],
        [
          'MAT-1005',
          'PLC Kontrol Ünitesi S7',
          'Otomasyon',
          'ADET',
          14,
          5,
          14500,
          '0001',
          { oem_code: 'S7-1214C', quality_grade: 'A - Birinci Sınıf' },
        ],
        [
          'MAT-1006',
          'Alüminyum Profil 40x40',
          'Hammadde',
          'M',
          280,
          80,
          215,
          '0003',
          { oem_code: 'AL-4040-E', quality_grade: 'B - Standart' },
        ],
      ]
    : [
        [
          'MAT-1001',
          'Stainless Steel Sheet 2mm',
          'Raw Material',
          'KG',
          420,
          100,
          4.5,
          '0001',
          { oem_code: 'ST-304-2MM', quality_grade: 'A' },
        ],
        [
          'MAT-1002',
          'Hydraulic Valve 24V',
          'Spare Part',
          'PCS',
          12,
          20,
          58,
          '0001',
          { oem_code: 'HV-24-PRO', quality_grade: 'A' },
        ],
        [
          'MAT-1003',
          'SKF Bearing 6205',
          'Mechanical',
          'PCS',
          95,
          30,
          11,
          '0002',
          { oem_code: 'SKF-6205-2RS', quality_grade: 'A' },
        ],
        [
          'MAT-1004',
          'Industrial Coating RAL 7035',
          'Consumable',
          'LT',
          8,
          25,
          14,
          '0002',
          { oem_code: 'RAL7035-IND', quality_grade: 'B' },
        ],
        [
          'MAT-1005',
          'PLC Controller Unit S7',
          'Automation',
          'PCS',
          14,
          5,
          420,
          '0001',
          { oem_code: 'S7-1214C', quality_grade: 'A' },
        ],
        [
          'MAT-1006',
          'Aluminum Extrusion 40x40',
          'Raw Material',
          'M',
          280,
          80,
          6.8,
          '0003',
          { oem_code: 'AL-4040-E', quality_grade: 'B' },
        ],
      ];

  const materialIds = [];
  for (let i = 0; i < materials.length; i++) {
    const [code, name, category, unit, qty, minStock, price, sloc, cf] = materials[i];
    // Insert with stock_qty=0 so 561 opening stock populates stock & FI ledger cleanly
    const res = await db.execute(
      `INSERT INTO mm_materials (code, name, category, unit, stock_qty, min_stock, unit_price, warehouse, custom_fields, created_at)
       VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
      [
        code,
        name,
        category,
        unit,
        minStock,
        price,
        sloc,
        JSON.stringify(cf),
        daysAgoIso(30 - i * 3),
      ]
    );
    materialIds.push({ id: res.insertId, code, name, qty, price, sloc });
  }

  const vendors = isTr
    ? [
        [
          'VND-2001',
          'Marmara Çelik Sanayi',
          'Kemal Aydın',
          'satis@marmaracelik.example',
          '+90 216 555 0101',
          '6120345891',
        ],
        [
          'VND-2002',
          'Bursa Hidrolik A.Ş.',
          'Selin Çetin',
          'info@bursahidrolik.example',
          '+90 224 555 0202',
          '1930456128',
        ],
        [
          'VND-2003',
          'Ege Otomasyon Ltd.',
          'Burak Şahin',
          'siparis@egeotomasyon.example',
          '+90 232 555 0303',
          '3290871456',
        ],
      ]
    : [
        [
          'VND-2001',
          'Nordic Steel Supply',
          'Erik Lind',
          'sales@nordicsteel.example',
          '+46 8 555 0101',
          'SE55601234',
        ],
        [
          'VND-2002',
          'Apex Hydraulics Inc.',
          'Rachel Green',
          'orders@apexhyd.example',
          '+1 312 555 0202',
          'US88-44120',
        ],
        [
          'VND-2003',
          'Prime Automation GmbH',
          'Lukas Weber',
          'info@primeauto.example',
          '+49 89 555 0303',
          'DE29844120',
        ],
      ];

  const vendorIds = [];
  for (const [code, name, contact, email, phone, tax] of vendors) {
    const res = await db.execute(
      `INSERT INTO mm_vendors (code, name, contact_name, email, phone, tax_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [code, name, contact, email, phone, tax, daysAgoIso(40)]
    );
    vendorIds.push({ id: res.insertId, name });
  }

  const systemUser = { id: null, name: 'System' };

  // Post 561 opening stock document via real inventory service (also creates balanced WE FI doc)
  await postMaterialDocument(
    db,
    {
      movement_type: '561',
      posting_date: daysAgoDate(28),
      reference: 'OPEN-2026',
      header_text: isTr ? 'Dönem başı stok açılışı' : 'Opening balance stock entry',
      items: materialIds.map((m) => ({
        material_id: m.id,
        quantity: m.qty,
        unit_price: m.price,
        storage_location: m.sloc,
      })),
    },
    systemUser,
    config
  );

  // Create purchase orders via number range
  const po1No = await nextNumber(db, 'PO', 0);
  const po2No = await nextNumber(db, 'PO', 0);
  const po3No = await nextNumber(db, 'PO', 0);

  const po1Total = round2(150 * materialIds[0].price);
  const po1Res = await db.execute(
    `INSERT INTO mm_purchase_orders (po_no, vendor_id, vendor_name, material_id, material_name, quantity, unit_price, total_amount, status, order_date, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'RECEIVED', ?, ?, ?)`,
    [
      po1No,
      vendorIds[0].id,
      vendorIds[0].name,
      materialIds[0].id,
      materialIds[0].name,
      150,
      materialIds[0].price,
      po1Total,
      daysAgoDate(14),
      isTr ? 'Hammadde tedarik siparişi' : 'Raw material replenishment',
      daysAgoIso(14),
    ]
  );

  // Post 101 GR referencing po1 and link receipt_mat_doc_id
  const gr1Doc = await postMaterialDocument(
    db,
    {
      movement_type: '101',
      posting_date: daysAgoDate(12),
      reference: po1No,
      header_text: isTr ? 'PO Mal Girişi' : 'PO Goods Receipt',
      items: [
        {
          material_id: materialIds[0].id,
          quantity: 150,
          unit_price: materialIds[0].price,
          storage_location: '0001',
          po_id: po1Res.insertId,
        },
      ],
    },
    systemUser,
    config
  );
  await db.execute('UPDATE mm_purchase_orders SET receipt_mat_doc_id = ? WHERE id = ?', [
    gr1Doc.id,
    po1Res.insertId,
  ]);

  const posRemaining = [
    [po2No, vendorIds[1], materialIds[1], 30, 'ORDERED', 4],
    [po3No, vendorIds[2], materialIds[4], 5, 'DRAFT', 1],
  ];
  for (const [poNo, vendor, mat, qty, status, dAgo] of posRemaining) {
    await db.execute(
      `INSERT INTO mm_purchase_orders (po_no, vendor_id, vendor_name, material_id, material_name, quantity, unit_price, total_amount, status, order_date, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        poNo,
        vendor.id,
        vendor.name,
        mat.id,
        mat.name,
        qty,
        mat.price,
        round2(qty * mat.price),
        status,
        daysAgoDate(dAgo),
        isTr ? 'Otomatik planlama siparişi' : 'Scheduled replenishment order',
        daysAgoIso(dAgo),
      ]
    );
  }
}

async function seedSD(db, config, isTr) {
  if ((await tableCount(db, 'sd_customers')) > 0) return;

  const vatRate = Number(config?.localization?.vatRate ?? 20);
  const currency = config?.localization?.currency || 'TRY';
  const companySlug = config?.company?.slug || 'erp';
  const fiEnabled = isModuleEnabled(config, 'FI');
  const systemUser = { id: null, name: 'System' };

  const customers = isTr
    ? [
        [
          'CUS-3001',
          'Yıldız Makine A.Ş.',
          'Hakan Koç',
          'satin.alma@yildizmakine.example',
          '+90 212 555 1100',
          '9450123874',
          'İkitelli OSB, İstanbul',
          { customer_tier: 'VIP' },
        ],
        [
          'CUS-3002',
          'Kuzey Lojistik Ltd.',
          'Ayşe Öztürk',
          'finans@kuzeylojistik.example',
          '+90 312 555 2200',
          '5480234912',
          'Ostim OSB, Ankara',
          { customer_tier: 'Kurumsal' },
        ],
        [
          'CUS-3003',
          'Akdeniz Teknoloji',
          'Can Yıldırım',
          'bilgi@akdeniztek.example',
          '+90 242 555 3300',
          '0320765123',
          'Konyaaltı, Antalya',
          { customer_tier: 'KOBİ' },
        ],
      ]
    : [
        [
          'CUS-3001',
          'Sterling Machinery Corp.',
          'David Miller',
          'ap@sterlingmach.example',
          '+1 212 555 1100',
          'US12-90876',
          '420 Industrial Pkwy, NY',
          { customer_tier: 'VIP' },
        ],
        [
          'CUS-3002',
          'Northgate Logistics Ltd.',
          'Sophie Turner',
          'finance@northgate.example',
          '+44 20 555 2200',
          'GB44908123',
          '88 Docklands Rd, London',
          { customer_tier: 'Enterprise' },
        ],
        [
          'CUS-3003',
          'Mediterranean Tech',
          'Marco Rossi',
          'info@medtech.example',
          '+39 02 555 3300',
          'IT08834129',
          'Via Torino 14, Milan',
          { customer_tier: 'SMB' },
        ],
      ];

  const custIds = [];
  for (const [code, name, contact, email, phone, tax, addr, cf] of customers) {
    const res = await db.execute(
      `INSERT INTO sd_customers (code, name, contact_name, email, phone, tax_id, address, custom_fields, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [code, name, contact, email, phone, tax, addr, JSON.stringify(cf), daysAgoIso(35)]
    );
    custIds.push({ id: res.insertId, name, tax, addr });
  }

  const orders = isTr
    ? [
        [
          custIds[0],
          [{ description: 'Hidrolik Pres Modülü', qty: 2, unit: 'ADET', unit_price: 42000 }],
          'INVOICED',
          18,
        ],
        [
          custIds[1],
          [{ description: 'Konveyör Rulman Seti', qty: 10, unit: 'ADET', unit_price: 3800 }],
          'SHIPPED',
          8,
        ],
        [
          custIds[2],
          [{ description: 'PLC Kontrol Panosu', qty: 1, unit: 'ADET', unit_price: 64000 }],
          'CONFIRMED',
          2,
        ],
      ]
    : [
        [
          custIds[0],
          [{ description: 'Hydraulic Press Module', qty: 2, unit: 'PCS', unit_price: 1450 }],
          'INVOICED',
          18,
        ],
        [
          custIds[1],
          [{ description: 'Conveyor Bearing Kit', qty: 10, unit: 'PCS', unit_price: 120 }],
          'SHIPPED',
          8,
        ],
        [
          custIds[2],
          [{ description: 'PLC Control Cabinet', qty: 1, unit: 'PCS', unit_price: 2100 }],
          'CONFIRMED',
          2,
        ],
      ];

  for (const [cust, items, status, dAgo] of orders) {
    const orderNo = await nextNumber(db, 'SO', 0);
    const subtotal = round2(items.reduce((s, it) => s + it.qty * it.unit_price, 0));
    const vatAmount = round2(subtotal * (vatRate / 100));
    const total = round2(subtotal + vatAmount);
    const orderDate = daysAgoDate(dAgo);

    const orderRes = await db.execute(
      `INSERT INTO sd_orders (order_no, customer_id, customer_name, items_json, subtotal, vat_rate, vat_amount, total_amount, status, order_date, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        orderNo,
        cust.id,
        cust.name,
        JSON.stringify(items),
        subtotal,
        vatRate,
        vatAmount,
        total,
        status,
        orderDate,
        isTr ? 'Standart teslimat koşulları' : 'Standard delivery terms',
        daysAgoIso(dAgo),
      ]
    );

    if (status === 'INVOICED') {
      const issueDate = daysAgoDate(dAgo - 1);
      const fy = Number(issueDate.slice(0, 4));
      const invoiceNo = await nextNumber(db, 'INVOICE', fy, companySlug);

      let seededFiDocId = null;
      if (fiEnabled) {
        const netMinor = toMinor(subtotal);
        const vatMinor = toMinor(vatAmount);
        const grossMinor = netMinor + vatMinor;
        const fiDoc = await postDocument(
          db,
          {
            header: {
              doc_type: 'DR',
              posting_date: issueDate,
              document_date: issueDate,
              reference: invoiceNo,
              header_text: `${isTr ? 'Fatura' : 'Invoice'} ${invoiceNo} - ${cust.name}`,
              currency,
              source: 'SD_INVOICE',
              source_id: invoiceNo,
            },
            lines: [
              {
                account_code: '120',
                debit_minor: grossMinor,
                credit_minor: 0,
                partner_type: 'CUSTOMER',
                partner_id: cust.id,
                text: invoiceNo,
              },
              { account_code: '600', debit_minor: 0, credit_minor: netMinor, text: cust.name },
              ...(vatMinor > 0
                ? [
                    {
                      account_code: '391',
                      debit_minor: 0,
                      credit_minor: vatMinor,
                      text: `KDV ${invoiceNo}`,
                    },
                  ]
                : []),
            ],
          },
          systemUser,
          config
        );
        seededFiDocId = fiDoc?.id ?? null;
      }

      await db.execute(
        `INSERT INTO sd_invoices (
          invoice_no, uuid, order_id, order_no, customer_id, customer_name, customer_tax_id,
          customer_address, items_json, subtotal, vat_rate, vat_amount, total_amount,
          currency, issue_date, status, fi_document_id, einvoice_status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ISSUED', ?, 'DRAFT', ?)`,
        [
          invoiceNo,
          crypto.randomUUID(),
          orderRes.insertId,
          orderNo,
          cust.id,
          cust.name,
          cust.tax,
          cust.addr,
          JSON.stringify(items),
          subtotal,
          vatRate,
          vatAmount,
          total,
          currency,
          issueDate,
          seededFiDocId,
          daysAgoIso(dAgo - 1),
        ]
      );
    }
  }
}

async function seedFI(db, config, isTr) {
  await seedAccounts(db);
  const existingManual = await db.queryOne(
    "SELECT COUNT(*) AS cnt FROM fi_documents WHERE source = 'MANUAL'"
  );
  if (Number(existingManual?.cnt ?? 0) > 0) return;

  const systemUser = { id: null, name: 'System' };
  const scale = isTr ? 1 : 0.1;

  const docs = [
    {
      date: monthsAgoDate(2, 10),
      type: 'SA',
      ref: 'CAP-2026',
      text: isTr ? 'Banka sermaye tahsilatı' : 'Bank capital deposit',
      lines: [
        {
          account_code: '102',
          debit: round2(250000 * scale),
          text: isTr ? 'Banka giriş' : 'Bank inflow',
        },
        {
          account_code: '500',
          credit: round2(250000 * scale),
          text: isTr ? 'Sermaye' : 'Share capital',
        },
      ],
    },
    {
      date: monthsAgoDate(1, 14),
      type: 'DR',
      ref: 'SLS-2026-Q1',
      text: isTr ? 'Proje satış hakedişi' : 'Project milestone revenue',
      lines: [
        {
          account_code: '102',
          debit: round2(180000 * scale),
          text: isTr ? 'Tahsilat' : 'Collection',
        },
        {
          account_code: '600',
          credit: round2(150000 * scale),
          text: isTr ? 'Yurt içi satış' : 'Domestic sales',
        },
        { account_code: '391', credit: round2(30000 * scale), text: 'KDV' },
      ],
    },
    {
      date: monthsAgoDate(1, 25),
      type: 'SA',
      ref: 'PAY-2026',
      text: isTr ? 'Aylık personel ücret tahakkuku' : 'Monthly payroll accrual',
      lines: [
        {
          account_code: '720',
          debit: round2(68000 * scale),
          text: isTr ? 'Direkt işçilik' : 'Direct labour',
        },
        {
          account_code: '335',
          credit: round2(68000 * scale),
          text: isTr ? 'Personele borçlar' : 'Due to personnel',
        },
      ],
    },
    {
      date: daysAgoDate(6),
      type: 'SA',
      ref: 'EXP-2026-01',
      text: isTr ? 'Ofis kira ve genel yönetim gideri' : 'Office rent and G&A expense',
      lines: [
        {
          account_code: '770',
          debit: round2(24000 * scale),
          text: isTr ? 'Genel yönetim' : 'G&A expense',
        },
        {
          account_code: '191',
          debit: round2(4800 * scale),
          text: isTr ? 'İndirilecek KDV' : 'Deductible VAT',
        },
        {
          account_code: '102',
          credit: round2(28800 * scale),
          text: isTr ? 'Banka ödeme' : 'Bank payment',
        },
      ],
    },
  ];

  for (const d of docs) {
    await postDocument(
      db,
      {
        header: {
          doc_type: d.type,
          posting_date: d.date,
          document_date: d.date,
          reference: d.ref,
          header_text: d.text,
          source: 'MANUAL',
        },
        lines: d.lines,
      },
      systemUser,
      config
    );
  }
}

async function seedHR(db, isTr) {
  if ((await tableCount(db, 'hr_employees')) > 0) return;

  const employees = isTr
    ? [
        [
          'Ahmet Yılmaz',
          'ahmet.yilmaz@anadolu-erp.local',
          'Bilgi Teknolojileri',
          'Sistem Mimarı',
          78000,
          '2022-03-14',
        ],
        [
          'Elif Kaya',
          'elif.kaya@anadolu-erp.local',
          'Satın Alma',
          'Lojistik Uzmanı',
          54000,
          '2023-06-01',
        ],
        [
          'Mehmet Demir',
          'mehmet.demir@anadolu-erp.local',
          'Satış',
          'Kıdemli Hesap Yöneticisi',
          62000,
          '2021-11-20',
        ],
        [
          'Zeynep Arslan',
          'zeynep.arslan@anadolu-erp.local',
          'Finans',
          'Mali İşler Müdürü',
          84000,
          '2020-02-10',
        ],
        [
          'Emre Özdemir',
          'emre.ozdemir@anadolu-erp.local',
          'Üretim',
          'Vardiya Amiri',
          58000,
          '2023-09-05',
        ],
      ]
    : [
        ['Daniel Carter', 'd.carter@demo.erp', 'IT', 'Systems Architect', 8200, '2022-03-14'],
        [
          'Hannah Brooks',
          'h.brooks@demo.erp',
          'Procurement',
          'Supply Chain Lead',
          6100,
          '2023-06-01',
        ],
        ['Michael Scott', 'm.scott@demo.erp', 'Sales', 'Account Executive', 6800, '2021-11-20'],
        ['Claire Bennett', 'c.bennett@demo.erp', 'Finance', 'Finance Manager', 8900, '2020-02-10'],
        ['James Wilson', 'j.wilson@demo.erp', 'Production', 'Shift Supervisor', 6400, '2023-09-05'],
      ];

  const empIds = [];
  for (const [name, email, dept, pos, salary, start] of employees) {
    const empNo = await nextNumber(db, 'EMP', 0);
    const res = await db.execute(
      `INSERT INTO hr_employees (emp_no, full_name, email, department, position, salary, start_date, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`,
      [empNo, name, email, dept, pos, salary, start, daysAgoIso(60)]
    );
    empIds.push({ id: res.insertId, name });
  }

  const leaves = [
    [
      empIds[1],
      'ANNUAL',
      daysAgoDate(-5),
      daysAgoDate(-9),
      5,
      isTr ? 'Yıllık planlı izin' : 'Annual vacation',
      'PENDING',
    ],
    [
      empIds[2],
      'SICK',
      daysAgoDate(10),
      daysAgoDate(9),
      2,
      isTr ? 'Sağlık raporu' : 'Medical leave',
      'APPROVED',
    ],
    [
      empIds[4],
      'EXCUSE',
      daysAgoDate(4),
      daysAgoDate(4),
      1,
      isTr ? 'Kişisel mazeret izni' : 'Personal day',
      'APPROVED',
    ],
  ];

  for (const [emp, type, start, end, days, reason, status] of leaves) {
    await db.execute(
      `INSERT INTO hr_leaves (employee_id, employee_name, leave_type, start_date, end_date, days, reason, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [emp.id, emp.name, type, start, end, days, reason, status, daysAgoIso(7)]
    );
  }
}

async function seedPP(db, isTr) {
  if ((await tableCount(db, 'pp_boms')) > 0) return;

  const boms = isTr
    ? [
        [
          'BOM-5001',
          'Hidrolik Pres Ünitesi HP-400',
          '2.1',
          [
            {
              code: 'MAT-1001',
              name: 'Paslanmaz Çelik Sac 2mm',
              qty: 45,
              unit: 'KG',
              unit_cost: 145,
            },
            { code: 'MAT-1002', name: 'Hidrolik Valf 24V', qty: 2, unit: 'ADET', unit_cost: 1850 },
            { code: 'MAT-1003', name: 'Rulman SKF 6205', qty: 4, unit: 'ADET', unit_cost: 320 },
          ],
          11505,
        ],
        [
          'BOM-5002',
          'PLC Otomasyon Panosu P-120',
          '1.4',
          [
            {
              code: 'MAT-1005',
              name: 'PLC Kontrol Ünitesi S7',
              qty: 1,
              unit: 'ADET',
              unit_cost: 14500,
            },
            {
              code: 'MAT-1006',
              name: 'Alüminyum Profil 40x40',
              qty: 12,
              unit: 'M',
              unit_cost: 215,
            },
          ],
          17080,
        ],
      ]
    : [
        [
          'BOM-5001',
          'Hydraulic Press Unit HP-400',
          '2.1',
          [
            {
              code: 'MAT-1001',
              name: 'Stainless Steel Sheet 2mm',
              qty: 45,
              unit: 'KG',
              unit_cost: 4.5,
            },
            { code: 'MAT-1002', name: 'Hydraulic Valve 24V', qty: 2, unit: 'PCS', unit_cost: 58 },
            { code: 'MAT-1003', name: 'SKF Bearing 6205', qty: 4, unit: 'PCS', unit_cost: 11 },
          ],
          362.5,
        ],
        [
          'BOM-5002',
          'PLC Automation Cabinet P-120',
          '1.4',
          [
            {
              code: 'MAT-1005',
              name: 'PLC Controller Unit S7',
              qty: 1,
              unit: 'PCS',
              unit_cost: 420,
            },
            {
              code: 'MAT-1006',
              name: 'Aluminum Extrusion 40x40',
              qty: 12,
              unit: 'M',
              unit_cost: 6.8,
            },
          ],
          501.6,
        ],
      ];

  const bomIds = [];
  for (const [code, productName, version, comps, unitCost] of boms) {
    const res = await db.execute(
      `INSERT INTO pp_boms (code, product_name, version, components, unit_cost, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [code, productName, version, JSON.stringify(comps), unitCost, daysAgoIso(25)]
    );
    bomIds.push({ id: res.insertId, productName });
  }

  const wos = [
    [
      bomIds[0],
      5,
      daysAgoDate(6),
      daysAgoDate(-2),
      'IN_PROGRESS',
      isTr ? 'Yıldız Makine siparişi için' : 'For Sterling Machinery order',
    ],
    [
      bomIds[1],
      3,
      daysAgoDate(-1),
      daysAgoDate(-8),
      'PLANNED',
      isTr ? 'Haftalık montaj planı' : 'Weekly assembly schedule',
    ],
    [
      bomIds[0],
      2,
      daysAgoDate(20),
      daysAgoDate(14),
      'COMPLETED',
      isTr ? 'Stok tamamlama üretimi' : 'Stock replenishment run',
    ],
  ];

  for (const [bom, qty, start, end, status, note] of wos) {
    const woNo = await nextNumber(db, 'WO', 0);
    await db.execute(
      `INSERT INTO pp_work_orders (wo_no, bom_id, product_name, quantity, planned_start, planned_end, status, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [woNo, bom.id, bom.productName, qty, start, end, status, note, daysAgoIso(10)]
    );
  }
}

export async function seedDatabase(db, config) {
  // Always ensure reference master data exists even when includeDemoData is false
  if (isModuleEnabled(config, 'FI')) await seedAccounts(db);
  if (isModuleEnabled(config, 'MM')) await seedStorageLocations(db);

  await seedUsers(db, config);

  const includeDemo = config?.deployment?.includeDemoData !== false;
  if (!includeDemo) return;

  const isTr = config?.localization?.language !== 'en';

  if (isModuleEnabled(config, 'MM')) await seedMM(db, config, isTr);
  if (isModuleEnabled(config, 'SD')) await seedSD(db, config, isTr);
  if (isModuleEnabled(config, 'FI')) await seedFI(db, config, isTr);
  if (isModuleEnabled(config, 'HR')) await seedHR(db, isTr);
  if (isModuleEnabled(config, 'PP')) await seedPP(db, isTr);

  if ((await tableCount(db, 'audit_logs')) === 0) {
    await db.execute(
      `INSERT INTO audit_logs (user_id, user_name, user_email, action, entity, entity_id, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        null,
        'System',
        'system@local',
        'SYSTEM_INIT',
        'system',
        config?.company?.companyCode || '1000',
        isTr
          ? `${config?.company?.name || 'ERP'} veritabanı ve demo veriler hazırlandı.`
          : `${config?.company?.name || 'ERP'} database and demo data initialized.`,
        new Date().toISOString(),
      ]
    );
  }
}
