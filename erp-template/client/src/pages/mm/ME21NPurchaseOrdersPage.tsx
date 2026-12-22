import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Edit3, Plus, RotateCcw, Send, XCircle } from 'lucide-react';
import { api, unwrapArray } from '../../api';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatDate, formatNumber, L } from '../../i18n';
import type { Material, PurchaseOrder, PurchaseOrderStatus, Vendor } from '../../types';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';

export function ME21NPurchaseOrdersPage() {
  const { lang, currency, notify } = useApp();
  const [rows, setRows] = useState<PurchaseOrder[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PurchaseOrder | null>(null);
  const [form, setForm] = useState({
    vendor_id: '',
    material_id: '',
    quantity: 10,
    unit_price: 0,
    expected_date: '',
    note: '',
  });
  const [saving, setSaving] = useState(false);

  const [revertTarget, setRevertTarget] = useState<PurchaseOrder | null>(null);
  const [revertReason, setRevertReason] = useState('');
  const [reverting, setReverting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [poRes, vRes, mRes] = await Promise.all([
        api.get('/api/mm/purchase-orders'),
        api.get('/api/mm/vendors'),
        api.get('/api/mm/materials'),
      ]);
      setRows(unwrapArray<PurchaseOrder>(poRes));
      setVendors(unwrapArray<Vendor>(vRes));
      setMaterials(unwrapArray<Material>(mRes));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Load error', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const vendorMap = new Map(vendors.map((v) => [v.id, v]));
  const materialMap = new Map(materials.map((m) => [m.id, m]));
  const filtered = statusFilter === 'ALL' ? rows : rows.filter((r) => r.status === statusFilter);

  const updateStatus = async (po: PurchaseOrder, status: PurchaseOrderStatus) => {
    try {
      await api.patch(`/api/mm/purchase-orders/${po.id}/status`, { status });
      notify(
        status === 'RECEIVED'
          ? L(
              lang,
              'Mal kabul (101) işlendi ve stok güncellendi.',
              'Goods receipt (101) posted and stock updated.'
            )
          : status === 'DRAFT'
            ? L(lang, 'Sipariş yeniden taslak olarak açıldı.', 'Purchase order reopened as Draft.')
            : L(lang, 'Sipariş durumu güncellendi.', 'PO status updated.')
      );
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Status update error', 'error');
    }
  };

  const handleRevertReceipt = async () => {
    if (!revertTarget) return;
    setReverting(true);
    try {
      await api.post(`/api/mm/purchase-orders/${revertTarget.id}/revert`, {
        target_status: 'ORDERED',
        reason: revertReason.trim() || undefined,
      });
      notify(
        L(
          lang,
          'Teslimat (102) ters kayıt ile geri alındı ve sipariş ORDERED durumuna döndü.',
          'Receipt reversed (102) and PO returned to ORDERED status.'
        ),
        'success'
      );
      setRevertTarget(null);
      setRevertReason('');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Revert error', 'error');
    } finally {
      setReverting(false);
    }
  };

  const openEdit = (po: PurchaseOrder) => {
    setEditing(po);
    setForm({
      vendor_id: po.vendor_id ? String(po.vendor_id) : '',
      material_id: po.material_id ? String(po.material_id) : '',
      quantity: Number(po.quantity ?? 1),
      unit_price: Number(po.unit_price ?? 0),
      expected_date: po.expected_date ? String(po.expected_date).slice(0, 10) : '',
      note: po.note || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        vendor_id: Number(form.vendor_id),
        material_id: Number(form.material_id),
        quantity: Number(form.quantity),
        unit_price: Number(form.unit_price),
        total_amount: Number(form.quantity) * Number(form.unit_price),
        expected_date: form.expected_date || undefined,
        note: form.note,
      };
      if (editing) {
        await api.put(`/api/mm/purchase-orders/${editing.id}`, payload);
        notify(L(lang, 'Satın alma siparişi güncellendi.', 'Purchase order updated.'));
      } else {
        await api.post('/api/mm/purchase-orders', payload);
        notify(L(lang, 'Satın alma siparişi oluşturuldu.', 'Purchase order created.'));
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save error', 'error');
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnDef<PurchaseOrder>[] = [
    {
      key: 'po_no',
      header: L(lang, 'Sipariş No', 'PO No'),
      render: (r) => (
        <span className="font-mono text-xs font-bold text-[var(--sap-brand-text)]">
          {r.po_no || `PO-${r.id}`}
        </span>
      ),
    },
    {
      key: 'vendor_id',
      header: L(lang, 'Tedarikçi', 'Vendor'),
      render: (r) => r.vendor_name || vendorMap.get(r.vendor_id ?? -1)?.name || '—',
    },
    {
      key: 'material_id',
      header: L(lang, 'Malzeme', 'Material'),
      render: (r) => {
        const m = materialMap.get(r.material_id ?? -1);
        return (
          <span>
            <span className="font-mono text-xs text-[var(--sap-text-subtle)] mr-1">
              {r.material_code || m?.code || ''}
            </span>
            {r.material_name || m?.name || '—'}
          </span>
        );
      },
    },
    {
      key: 'quantity',
      header: L(lang, 'Miktar', 'Qty'),
      align: 'right',
      render: (r) => (
        <span className="font-mono tabular-nums">{formatNumber(r.quantity, lang)}</span>
      ),
    },
    {
      key: 'total_amount',
      header: L(lang, 'Toplam', 'Total'),
      align: 'right',
      sortValue: (r) => Number(r.total_amount ?? r.quantity * r.unit_price),
      render: (r) => (
        <span className="font-mono tabular-nums font-semibold">
          {formatCurrency(r.total_amount ?? r.quantity * r.unit_price, currency, lang)}
        </span>
      ),
    },
    {
      key: 'status',
      header: L(lang, 'Durum', 'Status'),
      render: (r) => <StatusBadge status={r.status} lang={lang} />,
    },
    {
      key: 'created_at',
      header: L(lang, 'Tarih', 'Date'),
      render: (r) => (
        <span className="text-xs font-mono text-[var(--sap-text-muted)]">
          {formatDate(r.order_date || r.created_at, lang)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: L(lang, 'İşlem', 'Workflow'),
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1 justify-end">
          {(r.status === 'DRAFT' || r.status === 'ORDERED') && (
            <button
              type="button"
              onClick={() => openEdit(r)}
              className="p-1.5 rounded text-[var(--sap-text-muted)] hover:bg-[var(--sap-surface-2)] hover:text-[var(--sap-text)] cursor-pointer"
              title={L(lang, 'Düzenle', 'Edit')}
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
          )}
          {r.status === 'DRAFT' && (
            <button
              type="button"
              onClick={() => void updateStatus(r, 'ORDERED')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold bg-[var(--sap-info-bg)] text-[var(--sap-info)] hover:opacity-85 cursor-pointer"
            >
              <Send className="w-3 h-3" />
              {L(lang, 'Sipariş Ver', 'Order')}
            </button>
          )}
          {(r.status === 'DRAFT' || r.status === 'ORDERED') && (
            <>
              <button
                type="button"
                onClick={() => void updateStatus(r, 'RECEIVED')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold bg-[var(--sap-positive-bg)] text-[var(--sap-positive)] hover:opacity-85 cursor-pointer"
              >
                <CheckCircle2 className="w-3 h-3" />
                {L(lang, 'Teslim Al', 'Receive')}
              </button>
              <button
                type="button"
                onClick={() => void updateStatus(r, 'CANCELLED')}
                className="p-1 rounded text-[var(--sap-negative)] hover:bg-[var(--sap-negative-bg)] cursor-pointer"
                title={L(lang, 'İptal Et', 'Cancel')}
              >
                <XCircle className="w-4 h-4" />
              </button>
            </>
          )}
          {r.status === 'RECEIVED' && (
            <button
              type="button"
              onClick={() => {
                setRevertTarget(r);
                setRevertReason('');
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold border border-[var(--sap-critical-border)] bg-[var(--sap-critical-bg)] text-[var(--sap-critical)] hover:opacity-85 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              {L(lang, 'Teslimatı Geri Al (102)', 'Revert (102)')}
            </button>
          )}
          {r.status === 'CANCELLED' && (
            <button
              type="button"
              onClick={() => void updateStatus(r, 'DRAFT')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold bg-[var(--sap-surface-2)] text-[var(--sap-text)] hover:opacity-85 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              {L(lang, 'Yeniden Aç', 'Reopen')}
            </button>
          )}
        </div>
      ),
    },
  ];

  const liveTotal = Number(form.quantity || 0) * Number(form.unit_price || 0);

  return (
    <div>
      <PageHeader
        tcode="ME21N"
        title={L(lang, 'Satın Alma Siparişleri', 'Purchase Orders')}
        subtitle={L(
          lang,
          'Mal kabul (101) ve ters kayıtla teslimat geri alma (102) destekli satın alma iş akışı',
          'Purchase order workflow with goods receipt (101) and reversal (102)'
        )}
        actions={
          <button
            type="button"
            onClick={() => {
              const firstMat = materials[0];
              setEditing(null);
              setForm({
                vendor_id: vendors[0]?.id ? String(vendors[0].id) : '',
                material_id: firstMat?.id ? String(firstMat.id) : '',
                quantity: 10,
                unit_price: Number(firstMat?.unit_price ?? 0),
                expected_date: '',
                note: '',
              });
              setModalOpen(true);
            }}
            className="fiori-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {L(lang, 'Yeni Sipariş', 'New PO')}
          </button>
        }
      />

      <DataTable
        data={filtered}
        columns={columns}
        rowKey={(r) => r.id}
        lang={lang}
        loading={loading}
        exportFilename="me21n-purchase-orders"
        filterSlot={
          <select
            className="fiori-input w-auto py-1.5 text-xs"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">{L(lang, 'Tüm Durumlar', 'All Statuses')}</option>
            <option value="DRAFT">{L(lang, 'Taslak', 'Draft')}</option>
            <option value="ORDERED">{L(lang, 'Sipariş Verildi', 'Ordered')}</option>
            <option value="RECEIVED">{L(lang, 'Teslim Alındı', 'Received')}</option>
            <option value="CANCELLED">{L(lang, 'İptal', 'Cancelled')}</option>
          </select>
        }
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing
            ? L(
                lang,
                `Sipariş Düzenle — ${editing.po_no || `PO-${editing.id}`}`,
                `Edit PO — ${editing.po_no || `PO-${editing.id}`}`
              )
            : L(lang, 'Yeni Satın Alma Siparişi (ME21N)', 'New Purchase Order (ME21N)')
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
              form="me21n-form"
              disabled={saving}
              className="fiori-btn-primary px-5 py-2 text-sm cursor-pointer"
            >
              {saving ? L(lang, 'Kaydediliyor...', 'Saving...') : L(lang, 'Kaydet', 'Save')}
            </button>
          </>
        }
      >
        <form id="me21n-form" onSubmit={handleSave} className="space-y-3">
          <div>
            <label className="fiori-label">{L(lang, 'Tedarikçi *', 'Vendor *')}</label>
            <select
              className="fiori-input"
              required
              value={form.vendor_id}
              onChange={(e) => setForm({ ...form, vendor_id: e.target.value })}
            >
              <option value="">{L(lang, 'Tedarikçi seçin...', 'Select vendor...')}</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.code} — {v.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="fiori-label">{L(lang, 'Malzeme *', 'Material *')}</label>
            <select
              className="fiori-input"
              required
              value={form.material_id}
              onChange={(e) => {
                const mat = materials.find((m) => String(m.id) === e.target.value);
                setForm({
                  ...form,
                  material_id: e.target.value,
                  unit_price: mat ? Number(mat.unit_price) : form.unit_price,
                });
              }}
            >
              <option value="">{L(lang, 'Malzeme seçin...', 'Select material...')}</option>
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} — {m.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="fiori-label">{L(lang, 'Miktar *', 'Quantity *')}</label>
              <input
                type="number"
                min="1"
                step="any"
                required
                className="fiori-input tabular-nums"
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="fiori-label">
                {L(lang, `Birim Fiyat (${currency})`, `Unit Price (${currency})`)}
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                className="fiori-input tabular-nums"
                value={form.unit_price}
                onChange={(e) => setForm({ ...form, unit_price: Number(e.target.value) })}
              />
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[var(--sap-brand-soft)] flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--sap-text-muted)]">
              {L(lang, 'Toplam Tutar', 'Order Total')}
            </span>
            <span className="text-base font-bold font-mono tabular-nums text-[var(--sap-brand-text)]">
              {formatCurrency(liveTotal, currency, lang)}
            </span>
          </div>
          <div>
            <label className="fiori-label">{L(lang, 'Not', 'Note')}</label>
            <input
              className="fiori-input"
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
            />
          </div>
        </form>
      </Modal>

      {/* Revert Receipt (102) Modal */}
      <Modal
        open={Boolean(revertTarget)}
        onClose={() => setRevertTarget(null)}
        title={L(
          lang,
          `Teslimatı Geri Al (102) — ${revertTarget?.po_no || `PO-${revertTarget?.id}`}`,
          `Revert Receipt (102) — ${revertTarget?.po_no || `PO-${revertTarget?.id}`}`
        )}
        footer={
          <>
            <button
              type="button"
              onClick={() => setRevertTarget(null)}
              className="fiori-btn-secondary px-4 py-2 text-sm cursor-pointer"
            >
              {L(lang, 'Vazgeç', 'Cancel')}
            </button>
            <button
              type="button"
              disabled={reverting}
              onClick={() => void handleRevertReceipt()}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[var(--sap-critical)] text-white hover:opacity-90 cursor-pointer disabled:opacity-50"
            >
              {reverting
                ? L(lang, 'İşleniyor...', 'Reverting...')
                : L(lang, 'Ters Kayıt ile Geri Al', 'Confirm Revert')}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="text-[var(--sap-text-muted)] leading-relaxed">
            {L(
              lang,
              'Bağlı 101 malzeme belgesi için 102 ters kaydı (ve varsa FI RV belgesi) oluşturulur; sipariş tekrar ORDERED durumuna döner.',
              'Posts a 102 reversal for the linked goods receipt (plus FI RV if applicable) and returns the PO to ORDERED.'
            )}
          </p>
          <div>
            <label className="fiori-label">{L(lang, 'Gerekçe', 'Reason')}</label>
            <input
              className="fiori-input"
              value={revertReason}
              onChange={(e) => setRevertReason(e.target.value)}
              placeholder={L(lang, 'Hatalı mal kabul, iade vb.', 'Wrong delivery, return, etc.')}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
