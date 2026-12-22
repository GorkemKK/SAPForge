import { useCallback, useEffect, useState } from 'react';
import { Check, Edit3, FileCheck2, Plus, RotateCcw, Truck, XCircle } from 'lucide-react';
import { api, unwrapArray } from '../../api';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatDate, formatNumber, L } from '../../i18n';
import type { Customer, Material, SalesOrder, SalesOrderStatus } from '../../types';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';

export function VA01SalesOrdersPage() {
  const { lang, currency, vatRate, enabledModules, navigate, notify } = useApp();
  const [rows, setRows] = useState<SalesOrder[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SalesOrder | null>(null);
  const [form, setForm] = useState({
    customer_id: '',
    material_id: '',
    description: '',
    quantity: 1,
    unit_price: 0,
    note: '',
  });
  const [saving, setSaving] = useState(false);

  const [revertTarget, setRevertTarget] = useState<SalesOrder | null>(null);
  const [revertReason, setRevertReason] = useState('');
  const [reverting, setReverting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ordRes, cusRes] = await Promise.all([
        api.get('/api/sd/orders'),
        api.get('/api/sd/customers'),
      ]);
      setRows(unwrapArray<SalesOrder>(ordRes));
      setCustomers(unwrapArray<Customer>(cusRes));
      if (enabledModules.includes('MM')) {
        const mRes = await api.get('/api/mm/materials').catch(() => []);
        setMaterials(unwrapArray<Material>(mRes));
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Load error', 'error');
    } finally {
      setLoading(false);
    }
  }, [enabledModules, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const customerMap = new Map(customers.map((c) => [c.id, c]));
  const filtered = statusFilter === 'ALL' ? rows : rows.filter((r) => r.status === statusFilter);

  const updateStatus = async (order: SalesOrder, status: SalesOrderStatus) => {
    try {
      await api.patch(`/api/sd/orders/${order.id}/status`, { status });
      notify(
        status === 'INVOICED'
          ? L(
              lang,
              'Fatura (VF01) oluşturuldu' +
                (enabledModules.includes('FI') ? ' ve FI DR belgesi işlendi.' : '.'),
              'Invoice created (VF01)' +
                (enabledModules.includes('FI') ? ' and FI DR document posted.' : '.')
            )
          : status === 'SHIPPED'
            ? L(
                lang,
                'Sipariş sevk edildi' +
                  (enabledModules.includes('MM') ? ' (601 mal çıkışı).' : '.'),
                'Order shipped' + (enabledModules.includes('MM') ? ' (601 goods issue).' : '.')
              )
            : status === 'DRAFT'
              ? L(lang, 'Sipariş yeniden taslak olarak açıldı.', 'Order reopened as Draft.')
              : L(lang, 'Sipariş durumu güncellendi.', 'Sales order updated.')
      );
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Status update error', 'error');
    }
  };

  const handleRevertShipment = async () => {
    if (!revertTarget) return;
    setReverting(true);
    try {
      await api.post(`/api/sd/orders/${revertTarget.id}/revert-shipment`, {
        reason: revertReason.trim() || undefined,
      });
      notify(
        L(
          lang,
          'Sevkiyat (602) ters kayıt ile geri alındı ve sipariş CONFIRMED durumuna döndü.',
          'Shipment reversed (602) and order returned to CONFIRMED.'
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

  const openEdit = (order: SalesOrder) => {
    setEditing(order);
    setForm({
      customer_id: order.customer_id ? String(order.customer_id) : '',
      material_id: order.material_id ? String(order.material_id) : '',
      description: order.description || order.material_name || '',
      quantity: Number(order.quantity ?? 1),
      unit_price: Number(order.unit_price ?? 0),
      note: order.note || '',
    });
    setModalOpen(true);
  };

  const subtotal = Number(form.quantity || 0) * Number(form.unit_price || 0);
  const vatAmount = (subtotal * vatRate) / 100;
  const totalAmount = subtotal + vatAmount;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const mat = materials.find((m) => String(m.id) === form.material_id);
      const payload = {
        customer_id: Number(form.customer_id),
        material_id: form.material_id ? Number(form.material_id) : undefined,
        description: form.description || mat?.name || 'Sales Item',
        quantity: Number(form.quantity),
        unit_price: Number(form.unit_price),
        subtotal,
        vat_amount: vatAmount,
        total_amount: totalAmount,
        note: form.note,
      };
      if (editing) {
        await api.put(`/api/sd/orders/${editing.id}`, payload);
        notify(L(lang, 'Satış siparişi güncellendi.', 'Sales order updated.'));
      } else {
        await api.post('/api/sd/orders', payload);
        notify(L(lang, 'Satış siparişi oluşturuldu.', 'Sales order created.'));
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save error', 'error');
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnDef<SalesOrder>[] = [
    {
      key: 'order_no',
      header: L(lang, 'Sipariş No', 'Order No'),
      render: (r) => (
        <span className="font-mono text-xs font-bold text-[var(--sap-brand-text)]">
          {r.order_no || `SO-${r.id}`}
        </span>
      ),
    },
    {
      key: 'customer_id',
      header: L(lang, 'Müşteri', 'Customer'),
      render: (r) => r.customer_name || customerMap.get(r.customer_id ?? -1)?.name || '—',
    },
    {
      key: 'description',
      header: L(lang, 'Ürün / Açıklama', 'Item'),
      render: (r) => r.material_name || r.description || '—',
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
      header: L(lang, 'Genel Toplam', 'Total'),
      align: 'right',
      sortValue: (r) => Number(r.total_amount || 0),
      render: (r) => (
        <span className="font-mono tabular-nums font-bold text-[var(--sap-text)]">
          {formatCurrency(r.total_amount, currency, lang)}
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
      header: L(lang, 'İş Akışı', 'Workflow'),
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1 justify-end">
          {(r.status === 'DRAFT' || r.status === 'CONFIRMED') && (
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
              onClick={() => void updateStatus(r, 'CONFIRMED')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold bg-[var(--sap-info-bg)] text-[var(--sap-info)] cursor-pointer"
            >
              <Check className="w-3 h-3" />
              {L(lang, 'Onayla', 'Confirm')}
            </button>
          )}
          {r.status === 'CONFIRMED' && (
            <button
              type="button"
              onClick={() => void updateStatus(r, 'SHIPPED')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold bg-[var(--sap-info-bg)] text-[var(--sap-info)] cursor-pointer"
            >
              <Truck className="w-3 h-3" />
              {L(lang, 'Sevk', 'Ship')}
            </button>
          )}
          {r.status === 'SHIPPED' && (
            <button
              type="button"
              onClick={() => {
                setRevertTarget(r);
                setRevertReason('');
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold border border-[var(--sap-critical-border)] bg-[var(--sap-critical-bg)] text-[var(--sap-critical)] cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              {L(lang, 'Geri Al (602)', 'Revert (602)')}
            </button>
          )}
          {(r.status === 'DRAFT' || r.status === 'CONFIRMED' || r.status === 'SHIPPED') && (
            <button
              type="button"
              onClick={() => void updateStatus(r, 'INVOICED')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold bg-[var(--sap-positive-bg)] text-[var(--sap-positive)] cursor-pointer"
            >
              <FileCheck2 className="w-3 h-3" />
              {L(lang, 'Faturala', 'Invoice')}
            </button>
          )}
          {(r.status === 'DRAFT' || r.status === 'CONFIRMED') && (
            <button
              type="button"
              onClick={() => void updateStatus(r, 'CANCELLED')}
              className="p-1 rounded text-[var(--sap-negative)] hover:bg-[var(--sap-negative-bg)] cursor-pointer"
              title={L(lang, 'İptal', 'Cancel')}
            >
              <XCircle className="w-4 h-4" />
            </button>
          )}
          {r.status === 'CANCELLED' && (
            <button
              type="button"
              onClick={() => void updateStatus(r, 'DRAFT')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold bg-[var(--sap-surface-2)] text-[var(--sap-text)] cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              {L(lang, 'Yeniden Aç', 'Reopen')}
            </button>
          )}
          {r.status === 'INVOICED' && (
            <button
              type="button"
              onClick={() => navigate('VF01')}
              className="text-[11px] font-mono text-[var(--sap-text-muted)] hover:text-[var(--sap-brand-text)] hover:underline cursor-pointer"
              title={L(
                lang,
                'Faturalanan siparişleri iptal etmek için VF01 üzerinden VF11 kullanın.',
                'Use VF11 in VF01 to cancel invoiced orders.'
              )}
            >
              {L(lang, 'VF01 / VF11', 'VF01 / VF11')}
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        tcode="VA01"
        title={L(lang, 'Satış Siparişleri', 'Sales Orders')}
        subtitle={L(
          lang,
          `KDV (%${vatRate}) hesaplama, sevk (601/602) ve faturalandırma (VF01/VF11) iş akışı`,
          `VAT (${vatRate}%) calculation, delivery (601/602) and invoicing (VF01/VF11) workflow`
        )}
        actions={
          <button
            type="button"
            onClick={() => {
              const firstMat = materials[0];
              setEditing(null);
              setForm({
                customer_id: customers[0]?.id ? String(customers[0].id) : '',
                material_id: firstMat?.id ? String(firstMat.id) : '',
                description: firstMat?.name || '',
                quantity: 1,
                unit_price: Number(firstMat?.unit_price ?? 0),
                note: '',
              });
              setModalOpen(true);
            }}
            className="fiori-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {L(lang, 'Yeni Sipariş', 'New Order')}
          </button>
        }
      />

      <DataTable
        data={filtered}
        columns={columns}
        rowKey={(r) => r.id}
        lang={lang}
        loading={loading}
        exportFilename="va01-sales-orders"
        filterSlot={
          <select
            className="fiori-input w-auto py-1.5 text-xs"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">{L(lang, 'Tüm Durumlar', 'All Statuses')}</option>
            <option value="DRAFT">{L(lang, 'Taslak', 'Draft')}</option>
            <option value="CONFIRMED">{L(lang, 'Onaylandı', 'Confirmed')}</option>
            <option value="SHIPPED">{L(lang, 'Sevk Edildi', 'Shipped')}</option>
            <option value="INVOICED">{L(lang, 'Faturalandı', 'Invoiced')}</option>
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
                `Sipariş Düzenle — ${editing.order_no || `SO-${editing.id}`}`,
                `Edit Order — ${editing.order_no || `SO-${editing.id}`}`
              )
            : L(lang, 'Yeni Satış Siparişi (VA01)', 'New Sales Order (VA01)')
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
              form="va01-form"
              disabled={saving}
              className="fiori-btn-primary px-5 py-2 text-sm cursor-pointer"
            >
              {saving ? L(lang, 'Kaydediliyor...', 'Saving...') : L(lang, 'Kaydet', 'Save')}
            </button>
          </>
        }
      >
        <form id="va01-form" onSubmit={handleSave} className="space-y-3">
          <div>
            <label className="fiori-label">{L(lang, 'Müşteri *', 'Customer *')}</label>
            <select
              className="fiori-input"
              required
              value={form.customer_id}
              onChange={(e) => setForm({ ...form, customer_id: e.target.value })}
            >
              <option value="">{L(lang, 'Müşteri seçin...', 'Select customer...')}</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
          </div>

          {materials.length > 0 && (
            <div>
              <label className="fiori-label">
                {L(lang, 'Malzeme (Opsiyonel)', 'Material (Optional)')}
              </label>
              <select
                className="fiori-input"
                value={form.material_id}
                onChange={(e) => {
                  const mat = materials.find((m) => String(m.id) === e.target.value);
                  setForm({
                    ...form,
                    material_id: e.target.value,
                    description: mat ? mat.name : form.description,
                    unit_price: mat ? Number(mat.unit_price) : form.unit_price,
                  });
                }}
              >
                <option value="">{L(lang, 'Serbest kalem', 'Custom line item')}</option>
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.code} — {m.name} ({formatCurrency(m.unit_price, currency, lang)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="fiori-label">
              {L(lang, 'Açıklama / Ürün *', 'Description / Item *')}
            </label>
            <input
              className="fiori-input"
              required
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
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

          <div className="p-3.5 rounded-lg bg-[var(--sap-surface-2)] border border-[var(--sap-border)] space-y-1.5 text-sm">
            <div className="flex justify-between text-[var(--sap-text-muted)]">
              <span>{L(lang, 'Ara Toplam', 'Subtotal')}</span>
              <span className="font-mono tabular-nums">
                {formatCurrency(subtotal, currency, lang)}
              </span>
            </div>
            <div className="flex justify-between text-[var(--sap-text-muted)]">
              <span>{L(lang, `KDV (%${vatRate})`, `VAT (${vatRate}%)`)}</span>
              <span className="font-mono tabular-nums">
                {formatCurrency(vatAmount, currency, lang)}
              </span>
            </div>
            <div className="flex justify-between font-bold text-base pt-1.5 border-t border-[var(--sap-border)] text-[var(--sap-brand-text)]">
              <span>{L(lang, 'Genel Toplam', 'Grand Total')}</span>
              <span className="font-mono tabular-nums">
                {formatCurrency(totalAmount, currency, lang)}
              </span>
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

      {/* Revert Shipment (602) Modal */}
      <Modal
        open={Boolean(revertTarget)}
        onClose={() => setRevertTarget(null)}
        title={L(
          lang,
          `Sevkiyatı Geri Al (602) — ${revertTarget?.order_no || `SO-${revertTarget?.id}`}`,
          `Revert Shipment (602) — ${revertTarget?.order_no || `SO-${revertTarget?.id}`}`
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
              onClick={() => void handleRevertShipment()}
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
              'Bağlı 601 teslimat mal çıkışı için 602 ters kaydı (ve FI RV belgesi) oluşturulur; sipariş CONFIRMED durumuna döner.',
              'Posts a 602 reversal for the linked 601 goods issue (plus FI RV) and returns the order to CONFIRMED.'
            )}
          </p>
          <div>
            <label className="fiori-label">{L(lang, 'Gerekçe', 'Reason')}</label>
            <input
              className="fiori-input"
              value={revertReason}
              onChange={(e) => setRevertReason(e.target.value)}
              placeholder={L(lang, 'Teslimat iptali, iade vb.', 'Cancelled dispatch, return, etc.')}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
