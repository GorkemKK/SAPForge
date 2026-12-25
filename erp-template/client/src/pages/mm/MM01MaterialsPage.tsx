import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Edit3, History, Plus, Trash2 } from 'lucide-react';
import { api, unwrapArray } from '../../api';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatNumber, L, parseJsonObject } from '../../i18n';
import type { Material } from '../../types';
import { ChangeHistoryDrawer } from '../../components/ui/ChangeHistoryDrawer';
import { CustomFieldInputs } from '../../components/ui/CustomFieldInputs';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';

const EMPTY_FORM = {
  code: '',
  name: '',
  category: '',
  unit: 'Adet',
  stock_qty: 0,
  min_stock: 10,
  unit_price: 0,
  warehouse: 'Ana Depo',
  custom_fields: {} as Record<string, unknown>,
};

export function MM01MaterialsPage() {
  const { config, lang, currency, notify } = useApp();
  const [rows, setRows] = useState<Material[]>([]);
  const [loading, setLoading] = useState(true);
  const [onlyLow, setOnlyLow] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Material | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Material | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);

  const customFields = useMemo(
    () => (config?.customFields || []).filter((f) => f.entity === 'material'),
    [config?.customFields]
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/mm/materials');
      setRows(unwrapArray<Material>(res));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Load error', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const displayed = useMemo(
    () => (onlyLow ? rows.filter((r) => Number(r.stock_qty) <= Number(r.min_stock)) : rows),
    [rows, onlyLow]
  );

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, custom_fields: {} });
    setModalOpen(true);
  };

  const openEdit = (m: Material) => {
    setEditing(m);
    setForm({
      code: m.code || '',
      name: m.name || '',
      category: m.category || '',
      unit: m.unit || 'Adet',
      stock_qty: Number(m.stock_qty ?? 0),
      min_stock: Number(m.min_stock ?? 0),
      unit_price: Number(m.unit_price ?? 0),
      warehouse: m.warehouse || '',
      custom_fields: parseJsonObject(m.custom_fields),
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        stock_qty: Number(form.stock_qty),
        min_stock: Number(form.min_stock),
        unit_price: Number(form.unit_price),
        custom_fields: form.custom_fields,
      };
      if (editing) {
        await api.put(`/api/mm/materials/${editing.id}`, payload);
        notify(L(lang, 'Malzeme güncellendi.', 'Material updated.'));
      } else {
        await api.post('/api/mm/materials', payload);
        notify(L(lang, 'Yeni malzeme oluşturuldu.', 'Material created.'));
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save error', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (m: Material) => {
    if (!window.confirm(L(lang, `${m.code} silinsin mi?`, `Delete ${m.code}?`))) return;
    try {
      await api.del(`/api/mm/materials/${m.id}`);
      notify(L(lang, 'Malzeme silindi.', 'Material deleted.'));
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete error', 'error');
    }
  };

  const columns: ColumnDef<Material>[] = [
    {
      key: 'code',
      header: L(lang, 'Malzeme Kodu', 'Code'),
      render: (r) => (
        <span className="font-mono text-xs font-bold text-[var(--sap-brand-text)]">{r.code}</span>
      ),
    },
    {
      key: 'name',
      header: L(lang, 'Malzeme Adı', 'Name'),
      render: (r) => (
        <div>
          <div className="font-semibold text-[var(--sap-text)]">{r.name}</div>
          <div className="text-xs text-[var(--sap-text-subtle)]">{r.warehouse || '—'}</div>
        </div>
      ),
    },
    { key: 'category', header: L(lang, 'Kategori', 'Category') },
    {
      key: 'stock_qty',
      header: L(lang, 'Stok', 'Stock'),
      align: 'right',
      sortValue: (r) => Number(r.stock_qty || 0),
      render: (r) => {
        const isLow = Number(r.stock_qty) <= Number(r.min_stock);
        return (
          <div className="inline-flex items-center gap-1.5 justify-end tabular-nums">
            {isLow && <AlertTriangle className="w-3.5 h-3.5 text-[var(--sap-negative)]" />}
            <span
              className={`font-bold ${isLow ? 'text-[var(--sap-negative)]' : 'text-[var(--sap-text)]'}`}
            >
              {formatNumber(r.stock_qty, lang)}
            </span>
            <span className="text-xs text-[var(--sap-text-subtle)]">{r.unit}</span>
          </div>
        );
      },
    },
    {
      key: 'min_stock',
      header: L(lang, 'Min. Stok', 'Min'),
      align: 'right',
      sortValue: (r) => Number(r.min_stock || 0),
      render: (r) => (
        <span className="tabular-nums text-[var(--sap-text-muted)]">
          {formatNumber(r.min_stock, lang)}
        </span>
      ),
    },
    {
      key: 'unit_price',
      header: L(lang, 'Birim Fiyat', 'Unit Price'),
      align: 'right',
      sortValue: (r) => Number(r.unit_price || 0),
      render: (r) => (
        <span className="tabular-nums font-medium">
          {formatCurrency(r.unit_price, currency, lang)}
        </span>
      ),
    },
    ...customFields.slice(0, 3).map((cf) => ({
      key: `cf_${cf.key}`,
      header: cf.label,
      sortValue: (r: Material) => String(parseJsonObject(r.custom_fields)[cf.key] ?? ''),
      render: (r: Material) => {
        const val = parseJsonObject(r.custom_fields)[cf.key];
        return (
          <span className="text-xs px-2 py-0.5 rounded bg-[var(--sap-surface-2)] text-[var(--sap-text-muted)]">
            {val !== undefined && val !== '' ? String(val) : '—'}
          </span>
        );
      },
    })),
    {
      key: 'actions',
      header: L(lang, 'İşlemler', 'Actions'),
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => setHistoryTarget(r)}
            className="p-1.5 rounded text-[var(--sap-text-muted)] hover:bg-[var(--sap-surface-2)] hover:text-[var(--sap-text)] cursor-pointer"
            title={L(lang, 'Değişiklik Geçmişi', 'Change History')}
          >
            <History className="w-4 h-4" />
          </button>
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

  const lowCount = rows.filter((r) => Number(r.stock_qty) <= Number(r.min_stock)).length;

  return (
    <div>
      <PageHeader
        tcode="MM01"
        title={L(lang, 'Malzeme Kartları & Stok', 'Material Master & Stock')}
        subtitle={L(
          lang,
          'Ürün, hammadde, minimum stok seviyeleri ve dinamik özel alanlar',
          'Manage materials, stock thresholds, pricing and custom schema fields'
        )}
        actions={
          <button
            type="button"
            onClick={openCreate}
            className="fiori-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {L(lang, 'Yeni Malzeme', 'New Material')}
          </button>
        }
      />

      <DataTable
        data={displayed}
        columns={columns}
        rowKey={(r) => r.id}
        lang={lang}
        loading={loading}
        exportFilename="mm01-materials"
        searchFields={(r) => [
          r.code,
          r.name,
          r.category,
          r.warehouse,
          JSON.stringify(r.custom_fields || ''),
        ]}
        filterSlot={
          <button
            type="button"
            onClick={() => setOnlyLow((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
              onlyLow
                ? 'bg-[var(--sap-negative-bg)] border-[var(--sap-negative)]/40 text-[var(--sap-negative)]'
                : 'bg-[var(--sap-surface)] border-[var(--sap-border)] text-[var(--sap-text-muted)]'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            {L(lang, `Kritik Stok (${lowCount})`, `Low Stock (${lowCount})`)}
          </button>
        }
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        size="lg"
        title={
          editing
            ? L(lang, `Malzeme Düzenle — ${editing.code}`, `Edit Material — ${editing.code}`)
            : L(lang, 'Yeni Malzeme Kartı (MM01)', 'New Material Master (MM01)')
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
              form="mm01-form"
              disabled={saving}
              className="fiori-btn-primary px-5 py-2 text-sm cursor-pointer"
            >
              {saving ? L(lang, 'Kaydediliyor...', 'Saving...') : L(lang, 'Kaydet', 'Save')}
            </button>
          </>
        }
      >
        <form id="mm01-form" onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="fiori-label">{L(lang, 'Malzeme Kodu *', 'Material Code *')}</label>
              <input
                className="fiori-input font-mono"
                required
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                placeholder="MAT-1001"
              />
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Malzeme Adı *', 'Material Name *')}</label>
              <input
                className="fiori-input"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Kategori', 'Category')}</label>
              <input
                className="fiori-input"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                placeholder={L(lang, 'Hammadde / Mamul', 'Raw Material / Finished')}
              />
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Birim', 'Unit')}</label>
              <input
                className="fiori-input"
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                placeholder="Adet / Kg / Lt"
              />
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Mevcut Stok', 'Stock Qty')}</label>
              <input
                type="number"
                step="any"
                disabled={Boolean(editing)}
                className="fiori-input tabular-nums disabled:opacity-60 disabled:cursor-not-allowed"
                value={form.stock_qty}
                onChange={(e) => setForm({ ...form, stock_qty: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Minimum Stok', 'Min Stock')}</label>
              <input
                type="number"
                step="any"
                className="fiori-input tabular-nums"
                value={form.min_stock}
                onChange={(e) => setForm({ ...form, min_stock: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="fiori-label">
                {L(lang, `Birim Fiyat (${currency})`, `Unit Price (${currency})`)}
              </label>
              <input
                type="number"
                step="0.01"
                disabled={Boolean(editing && Number(editing.stock_qty) > 0)}
                className="fiori-input tabular-nums disabled:opacity-60 disabled:cursor-not-allowed"
                value={form.unit_price}
                onChange={(e) => setForm({ ...form, unit_price: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Depo', 'Warehouse')}</label>
              <input
                className="fiori-input"
                value={form.warehouse}
                onChange={(e) => setForm({ ...form, warehouse: e.target.value })}
              />
            </div>
          </div>

          {editing && (
            <p className="text-xs text-[var(--sap-text-muted)] bg-[var(--sap-surface-2)] border border-[var(--sap-border)] rounded-lg px-3 py-2">
              {L(
                lang,
                'Stok değişikliği için MIGO kullanın.',
                'Use MIGO for stock and valuated price changes.'
              )}
            </p>
          )}

          <CustomFieldInputs
            fields={customFields}
            values={form.custom_fields}
            lang={lang}
            onChange={(key, value) =>
              setForm((prev) => ({
                ...prev,
                custom_fields: { ...prev.custom_fields, [key]: value },
              }))
            }
          />
        </form>
      </Modal>

      <ChangeHistoryDrawer
        open={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        objectClass="material"
        objectId={historyTarget?.id ?? null}
        title={historyTarget ? `${historyTarget.code} — ${historyTarget.name}` : undefined}
      />
    </div>
  );
}
