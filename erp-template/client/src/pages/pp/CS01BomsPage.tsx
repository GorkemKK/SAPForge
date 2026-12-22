import { useCallback, useEffect, useState } from 'react';
import { Edit3, Plus, Trash2 } from 'lucide-react';
import { api, unwrapArray } from '../../api';
import { useApp } from '../../context/AppContext';
import { formatCurrency, L, parseJsonArray } from '../../i18n';
import type { Bom, BomComponent } from '../../types';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';

const NEW_COMPONENT = (): BomComponent => ({
  name: '',
  quantity: 1,
  unit: 'Adet',
  unit_cost: 0,
});

export function CS01BomsPage() {
  const { lang, currency, notify } = useApp();
  const [rows, setRows] = useState<Bom[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Bom | null>(null);
  const [code, setCode] = useState('');
  const [productName, setProductName] = useState('');
  const [version, setVersion] = useState('v1.0');
  const [components, setComponents] = useState<BomComponent[]>([NEW_COMPONENT()]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/pp/boms');
      setRows(unwrapArray<Bom>(res));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Load error', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const computedUnitCost = components.reduce(
    (sum, c) => sum + Number(c.quantity || 0) * Number(c.unit_cost || 0),
    0
  );

  const openEdit = (bom: Bom) => {
    setEditing(bom);
    setCode(bom.code || '');
    setProductName(bom.product_name || '');
    setVersion(bom.version || 'v1.0');
    const parsed = parseJsonArray<BomComponent>(bom.components);
    setComponents(parsed.length > 0 ? parsed : [NEW_COMPONENT()]);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        code,
        product_name: productName,
        version,
        components: components.filter((c) => c.name.trim() !== ''),
        unit_cost: computedUnitCost,
      };
      if (editing) {
        await api.put(`/api/pp/boms/${editing.id}`, payload);
        notify(L(lang, 'Ürün reçetesi (BOM) güncellendi.', 'BOM recipe updated.'));
      } else {
        await api.post('/api/pp/boms', payload);
        notify(L(lang, 'Ürün reçetesi (BOM) kaydedildi.', 'BOM recipe saved.'));
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save error', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (bom: Bom) => {
    if (!window.confirm(L(lang, `${bom.code} silinsin mi?`, `Delete ${bom.code}?`))) return;
    try {
      await api.del(`/api/pp/boms/${bom.id}`);
      notify(L(lang, 'Reçete silindi.', 'BOM deleted.'));
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete error', 'error');
    }
  };

  const columns: ColumnDef<Bom>[] = [
    {
      key: 'code',
      header: L(lang, 'Reçete Kodu', 'BOM Code'),
      render: (r) => (
        <span className="font-mono text-xs font-bold text-[var(--sap-brand-text)]">{r.code}</span>
      ),
    },
    {
      key: 'product_name',
      header: L(lang, 'Mamul / Ürün', 'Product Name'),
      render: (r) => <span className="font-semibold">{r.product_name}</span>,
    },
    {
      key: 'version',
      header: L(lang, 'Versiyon', 'Version'),
      render: (r) => (
        <span className="font-mono text-xs px-2 py-0.5 rounded bg-[var(--sap-surface-2)]">
          {r.version || 'v1.0'}
        </span>
      ),
    },
    {
      key: 'components',
      header: L(lang, 'Bileşenler', 'Components'),
      csvValue: (r) =>
        parseJsonArray<BomComponent>(r.components)
          .map((c) => `${c.name} (${c.quantity} ${c.unit})`)
          .join('; '),
      render: (r) => {
        const list = parseJsonArray<BomComponent>(r.components);
        return (
          <div className="flex flex-wrap gap-1">
            {list.slice(0, 4).map((c, idx) => (
              <span
                key={idx}
                className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--sap-brand-soft)] text-[var(--sap-text)]"
              >
                {c.name} ×{c.quantity}
              </span>
            ))}
            {list.length > 4 && (
              <span className="text-[11px] text-[var(--sap-text-subtle)]">+{list.length - 4}</span>
            )}
          </div>
        );
      },
    },
    {
      key: 'unit_cost',
      header: L(lang, 'Birim Maliyet', 'Unit Cost'),
      align: 'right',
      sortValue: (r) => Number(r.unit_cost || 0),
      render: (r) => (
        <span className="tabular-nums font-bold">
          {formatCurrency(r.unit_cost, currency, lang)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: L(lang, 'İşlemler', 'Actions'),
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => openEdit(r)}
            className="p-1.5 rounded text-[var(--sap-text-muted)] hover:bg-[var(--sap-brand-soft)] hover:text-[var(--sap-brand-text)] cursor-pointer"
            title={L(lang, 'Düzenle', 'Edit')}
          >
            <Edit3 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => void handleDelete(r)}
            className="p-1.5 rounded text-[var(--sap-text-muted)] hover:bg-[var(--sap-negative-bg)] hover:text-[var(--sap-negative)] cursor-pointer"
            title={L(lang, 'Sil', 'Delete')}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        tcode="CS01"
        title={L(lang, 'Ürün Reçeteleri (BOM)', 'Bills of Material (BOM)')}
        subtitle={L(
          lang,
          'Dinamik bileşen satırları ve otomatik birim üretim maliyeti hesaplama',
          'Define dynamic component rows with automatic unit cost rollup'
        )}
        actions={
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setCode(`BOM-${String(rows.length + 101).padStart(3, '0')}`);
              setProductName('');
              setVersion('v1.0');
              setComponents([NEW_COMPONENT()]);
              setModalOpen(true);
            }}
            className="fiori-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {L(lang, 'Yeni Reçete', 'New BOM')}
          </button>
        }
      />

      <DataTable
        data={rows}
        columns={columns}
        rowKey={(r) => r.id}
        lang={lang}
        loading={loading}
        exportFilename="cs01-boms"
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        size="lg"
        title={
          editing
            ? L(lang, `Ürün Reçetesi Düzenle — ${editing.code}`, `Edit BOM — ${editing.code}`)
            : L(lang, 'Yeni Ürün Reçetesi (CS01)', 'New Bill of Material (CS01)')
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="fiori-btn-secondary px-4 py-2 text-sm cursor-pointer"
            >
              {L(lang, 'Vazgeç', 'Cancel')}
            </button>
            <button
              type="submit"
              form="cs01-form"
              disabled={saving}
              className="fiori-btn-primary px-5 py-2 text-sm cursor-pointer"
            >
              {saving
                ? L(lang, 'Kaydediliyor...', 'Saving...')
                : L(lang, 'Reçeteyi Kaydet', 'Save BOM')}
            </button>
          </>
        }
      >
        <form id="cs01-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="fiori-label">{L(lang, 'Reçete Kodu *', 'BOM Code *')}</label>
              <input
                className="fiori-input font-mono"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Mamul Adı *', 'Product Name *')}</label>
              <input
                className="fiori-input"
                required
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
              />
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Versiyon', 'Version')}</label>
              <input
                className="fiori-input font-mono"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold uppercase tracking-wider text-[var(--sap-brand-text)]">
                {L(lang, 'Bileşen Satırları', 'Component Rows')}
              </label>
              <button
                type="button"
                onClick={() => setComponents((prev) => [...prev, NEW_COMPONENT()])}
                className="text-xs font-semibold text-[var(--sap-brand-text)] inline-flex items-center gap-1 hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {L(lang, 'Satır Ekle', 'Add Row')}
              </button>
            </div>
            <div className="space-y-2">
              {components.map((comp, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    className="fiori-input col-span-5 text-xs"
                    placeholder={L(lang, 'Bileşen adı', 'Component name')}
                    required
                    value={comp.name}
                    onChange={(e) =>
                      setComponents((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, name: e.target.value } : c))
                      )
                    }
                  />
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    className="fiori-input col-span-2 text-xs tabular-nums"
                    placeholder={L(lang, 'Miktar', 'Qty')}
                    value={comp.quantity}
                    onChange={(e) =>
                      setComponents((prev) =>
                        prev.map((c, i) =>
                          i === idx ? { ...c, quantity: Number(e.target.value) } : c
                        )
                      )
                    }
                  />
                  <input
                    className="fiori-input col-span-2 text-xs"
                    placeholder={L(lang, 'Birim', 'Unit')}
                    value={comp.unit}
                    onChange={(e) =>
                      setComponents((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, unit: e.target.value } : c))
                      )
                    }
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="fiori-input col-span-2 text-xs tabular-nums"
                    placeholder={L(lang, 'Maliyet', 'Cost')}
                    value={comp.unit_cost}
                    onChange={(e) =>
                      setComponents((prev) =>
                        prev.map((c, i) =>
                          i === idx ? { ...c, unit_cost: Number(e.target.value) } : c
                        )
                      )
                    }
                  />
                  <button
                    type="button"
                    disabled={components.length === 1}
                    onClick={() => setComponents((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 flex justify-center p-1.5 rounded-lg text-[var(--sap-negative)] hover:bg-[var(--sap-negative-bg)] disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[var(--sap-brand-soft)] flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--sap-text-muted)]">
              {L(lang, 'Hesaplanan Birim Maliyet', 'Calculated Unit Cost')}
            </span>
            <span className="text-base font-bold tabular-nums text-[var(--sap-brand-text)]">
              {formatCurrency(computedUnitCost, currency, lang)}
            </span>
          </div>
        </form>
      </Modal>
    </div>
  );
}
