import { useCallback, useEffect, useState } from 'react';
import { Edit3, History, Plus, Trash2 } from 'lucide-react';
import { api, unwrapArray } from '../../api';
import { useApp } from '../../context/AppContext';
import { L } from '../../i18n';
import type { Vendor } from '../../types';
import { ChangeHistoryDrawer } from '../../components/ui/ChangeHistoryDrawer';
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
};

export function XK01VendorsPage() {
  const { lang, notify } = useApp();
  const [rows, setRows] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Vendor | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Vendor | null>(null);
  const [form, setForm] = useState({ ...EMPTY });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/mm/vendors');
      setRows(unwrapArray<Vendor>(res));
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
    setForm({ ...EMPTY });
    setModalOpen(true);
  };

  const openEdit = (v: Vendor) => {
    setEditing(v);
    setForm({
      code: v.code || '',
      name: v.name || '',
      contact_name: v.contact_name || '',
      email: v.email || '',
      phone: v.phone || '',
      tax_id: v.tax_id || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await api.put(`/api/mm/vendors/${editing.id}`, form);
        notify(L(lang, 'Tedarikçi güncellendi.', 'Vendor updated.'));
      } else {
        await api.post('/api/mm/vendors', form);
        notify(L(lang, 'Tedarikçi kaydedildi.', 'Vendor created.'));
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save error', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (v: Vendor) => {
    if (!window.confirm(L(lang, `${v.name} silinsin mi?`, `Delete ${v.name}?`))) return;
    try {
      await api.del(`/api/mm/vendors/${v.id}`);
      notify(L(lang, 'Tedarikçi silindi.', 'Vendor deleted.'));
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete error', 'error');
    }
  };

  const columns: ColumnDef<Vendor>[] = [
    {
      key: 'code',
      header: L(lang, 'Kod', 'Code'),
      render: (r) => (
        <span className="font-mono text-xs font-bold text-[var(--sap-brand-text)]">{r.code}</span>
      ),
    },
    {
      key: 'name',
      header: L(lang, 'Tedarikçi Ünvanı', 'Vendor Name'),
      render: (r) => <span className="font-semibold">{r.name}</span>,
    },
    { key: 'contact_name', header: L(lang, 'Yetkili', 'Contact') },
    { key: 'email', header: L(lang, 'E-posta', 'Email') },
    { key: 'phone', header: L(lang, 'Telefon', 'Phone') },
    {
      key: 'tax_id',
      header: L(lang, 'Vergi No', 'Tax ID'),
      render: (r) => <span className="font-mono text-xs">{r.tax_id || '—'}</span>,
    },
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
        tcode="XK01"
        title={L(lang, 'Tedarikçiler', 'Vendors Master')}
        subtitle={L(
          lang,
          'Onaylı tedarikçi listesi, iletişim ve vergi bilgileri',
          'Approved supplier master records, contact info and tax IDs'
        )}
        actions={
          <button
            type="button"
            onClick={openCreate}
            className="fiori-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {L(lang, 'Yeni Tedarikçi', 'New Vendor')}
          </button>
        }
      />

      <DataTable
        data={rows}
        columns={columns}
        rowKey={(r) => r.id}
        lang={lang}
        loading={loading}
        exportFilename="xk01-vendors"
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing
            ? L(lang, `Tedarikçi Düzenle — ${editing.code}`, `Edit Vendor — ${editing.code}`)
            : L(lang, 'Yeni Tedarikçi (XK01)', 'New Vendor (XK01)')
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
              form="xk01-form"
              disabled={saving}
              className="fiori-btn-primary px-5 py-2 text-sm cursor-pointer"
            >
              {saving ? L(lang, 'Kaydediliyor...', 'Saving...') : L(lang, 'Kaydet', 'Save')}
            </button>
          </>
        }
      >
        <form
          id="xk01-form"
          onSubmit={handleSave}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <div>
            <label className="fiori-label">{L(lang, 'Tedarikçi Kodu *', 'Code *')}</label>
            <input
              className="fiori-input font-mono"
              required
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              placeholder="VND-1001"
            />
          </div>
          <div>
            <label className="fiori-label">{L(lang, 'Firma Adı *', 'Name *')}</label>
            <input
              className="fiori-input"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div>
            <label className="fiori-label">{L(lang, 'Yetkili Kişi', 'Contact Person')}</label>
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
        </form>
      </Modal>

      <ChangeHistoryDrawer
        open={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        objectClass="vendor"
        objectId={historyTarget?.id ?? null}
        title={historyTarget ? `${historyTarget.code} — ${historyTarget.name}` : undefined}
      />
    </div>
  );
}
