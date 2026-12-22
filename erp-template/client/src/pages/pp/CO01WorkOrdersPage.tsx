import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Edit3, Play, Plus, RotateCcw, XCircle } from 'lucide-react';
import { api, unwrapArray } from '../../api';
import { useApp } from '../../context/AppContext';
import { formatDate, formatNumber, L } from '../../i18n';
import type { Bom, WorkOrder, WorkOrderStatus } from '../../types';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';

export function CO01WorkOrdersPage() {
  const { lang, notify } = useApp();
  const [rows, setRows] = useState<WorkOrder[]>([]);
  const [boms, setBoms] = useState<Bom[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WorkOrder | null>(null);
  const [form, setForm] = useState({
    bom_id: '',
    product_name: '',
    quantity: 10,
    planned_start: new Date().toISOString().slice(0, 10),
    planned_end: '',
    note: '',
  });
  const [saving, setSaving] = useState(false);

  const [reopenTarget, setReopenTarget] = useState<WorkOrder | null>(null);
  const [reopenStatus, setReopenStatus] = useState<'PLANNED' | 'IN_PROGRESS'>('IN_PROGRESS');
  const [reopenReason, setReopenReason] = useState('');
  const [reopening, setReopening] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [woRes, bRes] = await Promise.all([
        api.get('/api/pp/work-orders'),
        api.get('/api/pp/boms'),
      ]);
      setRows(unwrapArray<WorkOrder>(woRes));
      setBoms(unwrapArray<Bom>(bRes));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Load error', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const bomMap = new Map(boms.map((b) => [b.id, b]));
  const filtered = statusFilter === 'ALL' ? rows : rows.filter((r) => r.status === statusFilter);

  const updateStatus = async (wo: WorkOrder, status: WorkOrderStatus) => {
    try {
      await api.patch(`/api/pp/work-orders/${wo.id}/status`, { status });
      notify(L(lang, 'İş emri durumu güncellendi.', 'Work order updated.'));
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Status error', 'error');
    }
  };

  const openEdit = (wo: WorkOrder) => {
    setEditing(wo);
    setForm({
      bom_id: wo.bom_id ? String(wo.bom_id) : '',
      product_name: wo.product_name || '',
      quantity: Number(wo.quantity ?? 1),
      planned_start: wo.planned_start ? String(wo.planned_start).slice(0, 10) : '',
      planned_end: wo.planned_end ? String(wo.planned_end).slice(0, 10) : '',
      note: wo.note || '',
    });
    setModalOpen(true);
  };

  const handleReopen = async () => {
    if (!reopenTarget) return;
    setReopening(true);
    try {
      await api.post(`/api/pp/work-orders/${reopenTarget.id}/reopen`, {
        target_status: reopenStatus,
        reason: reopenReason.trim() || undefined,
      });
      notify(L(lang, 'İş emri yeniden açıldı.', 'Work order reopened.'), 'success');
      setReopenTarget(null);
      setReopenReason('');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reopen error', 'error');
    } finally {
      setReopening(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const bom = boms.find((b) => String(b.id) === form.bom_id);
      const payload = {
        bom_id: form.bom_id ? Number(form.bom_id) : undefined,
        product_name: form.product_name || bom?.product_name || '',
        quantity: Number(form.quantity),
        planned_start: form.planned_start || undefined,
        planned_end: form.planned_end || undefined,
        note: form.note,
      };
      if (editing) {
        await api.put(`/api/pp/work-orders/${editing.id}`, payload);
        notify(L(lang, 'Üretim iş emri güncellendi.', 'Work order updated.'));
      } else {
        await api.post('/api/pp/work-orders', payload);
        notify(L(lang, 'Üretim iş emri oluşturuldu.', 'Work order created.'));
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save error', 'error');
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnDef<WorkOrder>[] = [
    {
      key: 'wo_no',
      header: L(lang, 'İş Emri No', 'WO No'),
      render: (r) => (
        <span className="font-mono text-xs font-bold text-[var(--sap-brand-text)]">
          {r.wo_no || `WO-${r.id}`}
        </span>
      ),
    },
    {
      key: 'product_name',
      header: L(lang, 'Üretilecek Ürün', 'Product'),
      render: (r) => {
        const bom = bomMap.get(r.bom_id ?? -1);
        return (
          <div>
            <div className="font-semibold">{r.product_name || bom?.product_name || '—'}</div>
            {(r.bom_code || bom?.code) && (
              <div className="font-mono text-[10px] text-[var(--sap-text-subtle)]">
                {r.bom_code || bom?.code}
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: 'quantity',
      header: L(lang, 'Hedef Miktar', 'Qty'),
      align: 'right',
      render: (r) => (
        <span className="tabular-nums font-bold">{formatNumber(r.quantity, lang)}</span>
      ),
    },
    {
      key: 'planned_start',
      header: L(lang, 'Plan Başlangıç', 'Planned Start'),
      render: (r) => (
        <span className="text-xs text-[var(--sap-text-muted)]">
          {formatDate(r.planned_start || r.created_at, lang)}
        </span>
      ),
    },
    {
      key: 'status',
      header: L(lang, 'Durum', 'Status'),
      render: (r) => <StatusBadge status={r.status} lang={lang} />,
    },
    {
      key: 'actions',
      header: L(lang, 'İş Akışı', 'Workflow'),
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1 justify-end">
          {(r.status === 'PLANNED' || r.status === 'IN_PROGRESS') && (
            <button
              type="button"
              onClick={() => openEdit(r)}
              className="p-1.5 rounded text-[var(--sap-text-muted)] hover:bg-[var(--sap-surface-2)] hover:text-[var(--sap-text)] cursor-pointer"
              title={L(lang, 'Düzenle', 'Edit')}
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
          )}
          {r.status === 'PLANNED' && (
            <button
              type="button"
              onClick={() => void updateStatus(r, 'IN_PROGRESS')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold bg-[var(--sap-info-bg)] text-[var(--sap-info)] cursor-pointer"
            >
              <Play className="w-3 h-3" />
              {L(lang, 'Başlat', 'Start')}
            </button>
          )}
          {(r.status === 'PLANNED' || r.status === 'IN_PROGRESS') && (
            <>
              <button
                type="button"
                onClick={() => void updateStatus(r, 'COMPLETED')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold bg-[var(--sap-positive-bg)] text-[var(--sap-positive)] cursor-pointer"
              >
                <CheckCircle2 className="w-3 h-3" />
                {L(lang, 'Tamamla', 'Complete')}
              </button>
              <button
                type="button"
                onClick={() => void updateStatus(r, 'CANCELLED')}
                className="p-1 rounded text-[var(--sap-negative)] hover:bg-[var(--sap-negative-bg)] cursor-pointer"
                title={L(lang, 'İptal', 'Cancel')}
              >
                <XCircle className="w-4 h-4" />
              </button>
            </>
          )}
          {(r.status === 'COMPLETED' || r.status === 'CANCELLED') && (
            <button
              type="button"
              onClick={() => {
                setReopenTarget(r);
                setReopenStatus('IN_PROGRESS');
                setReopenReason('');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold bg-[var(--sap-surface-2)] border border-[var(--sap-border-strong)] text-[var(--sap-text)] hover:opacity-85 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              {L(lang, 'Yeniden Aç', 'Reopen')}
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        tcode="CO01"
        title={L(lang, 'Üretim İş Emirleri', 'Production Work Orders')}
        subtitle={L(
          lang,
          'Planlama → Üretimde → Tamamlandı aşamaları ile atölye emir takibi',
          'Track shop-floor orders from Planned to In Progress and Completed'
        )}
        actions={
          <button
            type="button"
            onClick={() => {
              const first = boms[0];
              setEditing(null);
              setForm({
                bom_id: first ? String(first.id) : '',
                product_name: first?.product_name || '',
                quantity: 10,
                planned_start: new Date().toISOString().slice(0, 10),
                planned_end: '',
                note: '',
              });
              setModalOpen(true);
            }}
            className="fiori-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {L(lang, 'Yeni İş Emri', 'New Work Order')}
          </button>
        }
      />

      <DataTable
        data={filtered}
        columns={columns}
        rowKey={(r) => r.id}
        lang={lang}
        loading={loading}
        exportFilename="co01-work-orders"
        filterSlot={
          <select
            className="fiori-input w-auto py-1.5 text-xs"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">{L(lang, 'Tüm Durumlar', 'All Statuses')}</option>
            <option value="PLANNED">{L(lang, 'Planlandı', 'Planned')}</option>
            <option value="IN_PROGRESS">{L(lang, 'Üretimde', 'In Progress')}</option>
            <option value="COMPLETED">{L(lang, 'Tamamlandı', 'Completed')}</option>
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
                `İş Emri Düzenle — ${editing.wo_no || `WO-${editing.id}`}`,
                `Edit Work Order — ${editing.wo_no || `WO-${editing.id}`}`
              )
            : L(lang, 'Yeni Üretim İş Emri (CO01)', 'New Work Order (CO01)')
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
              form="co01-form"
              disabled={saving}
              className="fiori-btn-primary px-5 py-2 text-sm cursor-pointer"
            >
              {saving ? L(lang, 'Oluşturuluyor...', 'Creating...') : L(lang, 'Oluştur', 'Create')}
            </button>
          </>
        }
      >
        <form id="co01-form" onSubmit={handleSave} className="space-y-3">
          <div>
            <label className="fiori-label">{L(lang, 'Ürün Reçetesi (BOM)', 'BOM Recipe')}</label>
            <select
              className="fiori-input"
              value={form.bom_id}
              onChange={(e) => {
                const bom = boms.find((b) => String(b.id) === e.target.value);
                setForm({
                  ...form,
                  bom_id: e.target.value,
                  product_name: bom ? bom.product_name : form.product_name,
                });
              }}
            >
              <option value="">{L(lang, 'Reçetesiz / Serbest', 'Custom / No BOM')}</option>
              {boms.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.product_name} ({b.version})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="fiori-label">{L(lang, 'Ürün Adı *', 'Product Name *')}</label>
            <input
              className="fiori-input"
              required
              value={form.product_name}
              onChange={(e) => setForm({ ...form, product_name: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="fiori-label">{L(lang, 'Miktar *', 'Quantity *')}</label>
              <input
                type="number"
                min="1"
                required
                className="fiori-input tabular-nums"
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Plan Başlangıç', 'Planned Start')}</label>
              <input
                type="date"
                className="fiori-input"
                value={form.planned_start}
                onChange={(e) => setForm({ ...form, planned_start: e.target.value })}
              />
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Plan Bitiş', 'Planned End')}</label>
              <input
                type="date"
                className="fiori-input"
                value={form.planned_end}
                onChange={(e) => setForm({ ...form, planned_end: e.target.value })}
              />
            </div>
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

      {/* Reopen Work Order Modal */}
      <Modal
        open={Boolean(reopenTarget)}
        onClose={() => setReopenTarget(null)}
        title={L(
          lang,
          `İş Emrini Yeniden Aç — ${reopenTarget?.wo_no || `WO-${reopenTarget?.id}`}`,
          `Reopen Work Order — ${reopenTarget?.wo_no || `WO-${reopenTarget?.id}`}`
        )}
        footer={
          <>
            <button
              type="button"
              onClick={() => setReopenTarget(null)}
              className="fiori-btn-secondary px-4 py-2 text-sm cursor-pointer"
            >
              {L(lang, 'Vazgeç', 'Cancel')}
            </button>
            <button
              type="button"
              disabled={reopening}
              onClick={() => void handleReopen()}
              className="fiori-btn-primary px-4 py-2 text-sm cursor-pointer"
            >
              {reopening ? L(lang, 'Açılıyor...', 'Reopening...') : L(lang, 'Yeniden Aç', 'Reopen')}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="fiori-label">{L(lang, 'Hedef Durum', 'Target Status')}</label>
            <select
              className="fiori-input"
              value={reopenStatus}
              onChange={(e) => setReopenStatus(e.target.value as 'PLANNED' | 'IN_PROGRESS')}
            >
              <option value="IN_PROGRESS">
                {L(lang, 'Üretimde (IN_PROGRESS)', 'In Progress')}
              </option>
              <option value="PLANNED">{L(lang, 'Planlandı (PLANNED)', 'Planned')}</option>
            </select>
          </div>
          <div>
            <label className="fiori-label">{L(lang, 'Gerekçe', 'Reason')}</label>
            <input
              className="fiori-input"
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              placeholder={L(lang, 'Revizyon, yeniden üretim vb.', 'Revision, rework, etc.')}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
