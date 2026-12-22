import { useCallback, useEffect, useMemo, useState } from 'react';
import { Edit3, History, Plus, Trash2 } from 'lucide-react';
import { api, unwrapArray } from '../../api';
import { useApp } from '../../context/AppContext';
import { L, parseJsonObject } from '../../i18n';
import type { Customer } from '../../types';
import { ChangeHistoryDrawer } from '../../components/ui/ChangeHistoryDrawer';
import { CustomFieldInputs } from '../../components/ui/CustomFieldInputs';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';

const EMPTY = {
  code: '',
  name: '',
  contact_name: '',
  email: '',
  phone: '',
  tax_id: '',
  address: '',
  custom_fields: {} as Record<string, unknown>,
};

export function XD01CustomersPage() {
  const { config, lang, notify } = useApp();
  const [rows, setRows] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Customer | null>(null);
  const [form, setForm] = useState({ ...EMPTY });
  const [saving, setSaving] = useState(false);

  const customFields = useMemo(
    () => (config?.customFields || []).filter((f) => f.entity === 'customer'),
    [config?.customFields]
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/sd/customers');
      setRows(unwrapArray<Customer>(res));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Load error', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY, custom_fields: {} });
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setForm({
      code: c.code || '',
      name: c.name || '',
      contact_name: c.contact_name || '',
      email: c.email || '',
      phone: c.phone || '',
      tax_id: c.tax_id || '',
      address: c.address || '',
      custom_fields: parseJsonObject(c.custom_fields),
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await api.put(`/api/sd/customers/${editing.id}`, form);
        notify(L(lang, 'Müşteri güncellendi.', 'Customer updated.'));
      } else {
        await api.post('/api/sd/customers', form);
        notify(L(lang, 'Müşteri oluşturuldu.', 'Customer created.'));
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save error', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c: Customer) => {
    if (!window.confirm(L(lang, `${c.name} silinsin mi?`, `Delete ${c.name}?`))) return;
    try {
      await api.del(`/api/sd/customers/${c.id}`);
      notify(L(lang, 'Müşteri silindi.', 'Customer deleted.'));
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete error', 'error');
    }
  };

  const columns: ColumnDef<Customer>[] = [
    {
      key: 'code',
      header: L(lang, 'Kod', 'Code'),
      render: (r) => (
        <span className="font-mono text-xs font-bold text-[var(--sap-brand-text)]">{r.code}</span>
      ),
    },
    {
      key: 'name',
      header: L(lang, 'Müşteri Adı', 'Customer Name'),
      render: (r) => (
        <div>
          <div className="font-semibold">{r.name}</div>
          {r.address && (
            <div className="text-xs text-[var(--sap-text-subtle)] truncate max-w-[220px]">
              {r.address}
            </div>
          )}
        </div>
      ),
    },
    { key: 'contact_name', header: L(lang, 'Yetkili', 'Contact') },
    { key: 'email', header: L(lang, 'E-posta', 'Email') },
    { key: 'phone', header: L(lang, 'Telefon', 'Phone') },
    {
      key: 'tax_id',
      header: L(lang, 'Vergi No', 'Tax ID'),
      render: (r) => <span className="font-mono text-xs">{r.tax_id || '—'}</span>,
    },
    ...customFields.slice(0, 3).map((cf) => ({
      key: `cf_${cf.key}`,
      header: cf.label,
      sortValue: (r: Customer) => String(parseJsonObject(r.custom_fields)[cf.key] ?? ''),
      render: (r: Customer) => {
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

  return (
    <div>
      <PageHeader
        tcode="XD01"
        title={L(lang, 'Müşteriler', 'Customers Master')}
        subtitle={L(
          lang,
          'Müşteri ana verileri, fatura adresleri ve özelleştirilmiş alanlar',
          'Customer master records, billing addresses and dynamic custom fields'
        )}
        actions={
          <button
            type="button"
            onClick={openCreate}
            className="fiori-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {L(lang, 'Yeni Müşteri', 'New Customer')}
          </button>
        }
      />

      <DataTable
        data={rows}
        columns={columns}
        rowKey={(r) => r.id}
        lang={lang}
        loading={loading}
        exportFilename="xd01-customers"
        searchFields={(r) => [
          r.code,
          r.name,
          r.contact_name,
          r.email,
          r.tax_id,
          JSON.stringify(r.custom_fields || ''),
        ]}
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        size="lg"
        title={
          editing
            ? L(lang, `Müşteri Düzenle — ${editing.code}`, `Edit Customer — ${editing.code}`)
            : L(lang, 'Yeni Müşteri Kartı (XD01)', 'New Customer Master (XD01)')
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
              form="xd01-form"
              disabled={saving}
              className="fiori-btn-primary px-5 py-2 text-sm cursor-pointer"
            >
              {saving ? L(lang, 'Kaydediliyor...', 'Saving...') : L(lang, 'Kaydet', 'Save')}
            </button>
          </>
        }
      >
        <form id="xd01-form" onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="fiori-label">{L(lang, 'Müşteri Kodu *', 'Code *')}</label>
              <input
                className="fiori-input font-mono"
                required
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                placeholder="CUS-1001"
              />
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Müşteri Ünvanı *', 'Name *')}</label>
              <input
                className="fiori-input"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Yetkili Kişi', 'Contact')}</label>
              <input
                className="fiori-input"
                value={form.contact_name}
                onChange={(e) => setForm({ ...form, contact_name: e.target.value })}
              />
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Vergi No', 'Tax ID')}</label>
              <input
                className="fiori-input font-mono"
                value={form.tax_id}
                onChange={(e) => setForm({ ...form, tax_id: e.target.value })}
              />
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'E-posta', 'Email')}</label>
              <input
                type="email"
                className="fiori-input"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Telefon', 'Phone')}</label>
              <input
                className="fiori-input"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="fiori-label">{L(lang, 'Adres', 'Address')}</label>
              <textarea
                className="fiori-input"
                rows={2}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>
          </div>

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
        objectClass="customer"
        objectId={historyTarget?.id ?? null}
        title={historyTarget ? `${historyTarget.code} — ${historyTarget.name}` : undefined}
      />
    </div>
  );
}
