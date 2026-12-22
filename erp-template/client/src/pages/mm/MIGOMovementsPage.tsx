import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { api, unwrapArray } from '../../api';
import { useApp } from '../../context/AppContext';
import { formatCurrency, L } from '../../i18n';
import type {
  Material,
  MaterialDocument,
  MovementTypeDef,
  PurchaseOrder,
  StorageLocation,
} from '../../types';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';

interface MigoDraftItem {
  id: number;
  material_id: string;
  quantity: string;
  storage_location: string;
  to_storage_location: string;
  unit_price: string;
  po_id: string;
  cost_center: string;
  order_ref: string;
}

const makeItem = (id: number, defaultLoc = '0001'): MigoDraftItem => ({
  id,
  material_id: '',
  quantity: '1',
  storage_location: defaultLoc,
  to_storage_location: '0002',
  unit_price: '',
  po_id: '',
  cost_center: 'CC-GEN',
  order_ref: '',
});

export function MIGOMovementsPage() {
  const { lang, currency, navigate, notify } = useApp();
  const [movementTypes, setMovementTypes] = useState<MovementTypeDef[]>([]);
  const [locations, setLocations] = useState<StorageLocation[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [loading, setLoading] = useState(true);

  const [movementType, setMovementType] = useState('101');
  const [postingDate, setPostingDate] = useState(new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState('');
  const [headerText, setHeaderText] = useState('');
  const [items, setItems] = useState<MigoDraftItem[]>([makeItem(1, '0001')]);
  const [nextId, setNextId] = useState(2);
  const [saving, setSaving] = useState(false);
  const [lastDoc, setLastDoc] = useState<MaterialDocument | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [mtRes, locRes, matRes, poRes] = await Promise.all([
        api.get('/api/mm/movement-types'),
        api.get('/api/mm/storage-locations'),
        api.get('/api/mm/materials'),
        api.get('/api/mm/purchase-orders').catch(() => []),
      ]);
      const mts = unwrapArray<MovementTypeDef>(mtRes);
      const locs = unwrapArray<StorageLocation>(locRes);
      const mats = unwrapArray<Material>(matRes);
      setMovementTypes(mts);
      setLocations(locs);
      setMaterials(mats);
      setPurchaseOrders(unwrapArray<PurchaseOrder>(poRes));
      if (mts.length > 0) {
        setMovementType((prev) => (mts.some((m) => m.code === prev) ? prev : mts[0].code));
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Load error', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const activeType = useMemo(
    () => movementTypes.find((m) => m.code === movementType) || null,
    [movementTypes, movementType]
  );

  const reqs = new Set(activeType?.requires || []);
  const needsPo = reqs.has('po') || reqs.has('po_id');
  const needsUnitPrice = reqs.has('unit_price') || movementType === '101' || movementType === '561';
  const needsCostCenter = reqs.has('cost_center');
  const needsOrderRef = reqs.has('order_ref');
  const needsToLoc = reqs.has('to_storage_location');

  const updateItem = (id: number, patch: Partial<MigoDraftItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const addItem = () => {
    setItems((prev) => [...prev, makeItem(nextId, locations[0]?.code || '0001')]);
    setNextId((n) => n + 1);
  };

  const removeItem = (id: number) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((it) => it.id !== id) : prev));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payloadItems = items.map((it) => {
        const obj: Record<string, unknown> = {
          material_id: Number(it.material_id),
          quantity: Number(it.quantity),
          storage_location: it.storage_location || '0001',
        };
        if (needsToLoc && it.to_storage_location) {
          obj.to_storage_location = it.to_storage_location;
        }
        if (needsUnitPrice && it.unit_price !== '') {
          obj.unit_price = Number(it.unit_price);
        }
        if (needsPo && it.po_id) {
          obj.po_id = Number(it.po_id);
        }
        if (needsCostCenter && it.cost_center.trim()) {
          obj.cost_center = it.cost_center.trim();
        }
        if (needsOrderRef && it.order_ref.trim()) {
          obj.order_ref = it.order_ref.trim();
        }
        return obj;
      });

      const res = await api.post<{ item?: MaterialDocument } & MaterialDocument>(
        '/api/mm/material-documents',
        {
          movement_type: movementType,
          posting_date: postingDate,
          reference: reference.trim() || undefined,
          header_text: headerText.trim() || undefined,
          items: payloadItems,
        }
      );

      const doc = (res && 'item' in res && res.item ? res.item : res) as MaterialDocument;
      setLastDoc(doc);
      setReference('');
      setHeaderText('');
      setItems([makeItem(nextId, locations[0]?.code || '0001')]);
      setNextId((n) => n + 1);
      notify(
        L(
          lang,
          `Malzeme belgesi oluşturuldu: ${doc.mat_doc_no}`,
          `Material document posted: ${doc.mat_doc_no}`
        ),
        'success'
      );
      void load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Post error', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        tcode="MIGO"
        title={L(lang, 'Malzeme Hareketleri', 'Goods Movements')}
        subtitle={L(
          lang,
          'Hareket türü bazlı çok kalemli malzeme belgesi kaydı, depo transferi ve otomatik FI entegrasyonu',
          'Multi-item material document posting by movement type with storage location tracking and FI integration'
        )}
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('MB51')}
              className="fiori-btn-secondary px-3 py-1.5 text-xs font-mono cursor-pointer"
            >
              MB51 · {L(lang, 'Belgeler', 'Mat. Docs')}
            </button>
            <button
              type="button"
              onClick={() => navigate('MMBE')}
              className="fiori-btn-secondary px-3 py-1.5 text-xs font-mono cursor-pointer"
            >
              MMBE · {L(lang, 'Stok', 'Stock')}
            </button>
          </div>
        }
      />

      {lastDoc && (
        <div className="p-4 rounded-md border border-[var(--sap-positive)]/35 bg-[var(--sap-positive-bg)] flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="flex items-start gap-2.5 text-[var(--sap-positive)]">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div>
                {L(lang, 'Malzeme Belgesi:', 'Material Document:')}{' '}
                <strong className="font-mono">{lastDoc.mat_doc_no}</strong> ({lastDoc.movement_type}
                )
              </div>
              <div className="text-xs">
                {lastDoc.fi_document_no ? (
                  <>
                    {L(lang, 'Bağlı FI Muhasebe Belgesi:', 'Linked FI Accounting Document:')}{' '}
                    <strong className="font-mono">{lastDoc.fi_document_no}</strong>
                  </>
                ) : (
                  L(
                    lang,
                    'Bu hareket türü için muhasebe belgesi oluşturulmadı (depo içi transfer veya FI devre dışı).',
                    'No FI document generated for this movement type.'
                  )
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs font-semibold">
            <button
              type="button"
              onClick={() => navigate('MB51')}
              className="underline text-[var(--sap-positive)] cursor-pointer"
            >
              MB51
            </button>
            {lastDoc.fi_document_no && (
              <button
                type="button"
                onClick={() => navigate('FB03')}
                className="underline text-[var(--sap-positive)] cursor-pointer"
              >
                FB03
              </button>
            )}
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="fiori-card overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--sap-border)] bg-[var(--sap-surface-2)]/60 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{L(lang, 'Belge Başlığı', 'Document Header')}</h2>
          {activeType && <StatusBadge status={activeType.direction} lang={lang} />}
        </div>

        <div className="p-4 sm:p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="fiori-label">{L(lang, 'Hareket Türü *', 'Movement Type *')}</label>
              <select
                className="fiori-input font-mono"
                value={movementType}
                onChange={(e) => setMovementType(e.target.value)}
                disabled={loading && movementTypes.length === 0}
              >
                {movementTypes.map((mt) => (
                  <option key={mt.code} value={mt.code}>
                    {mt.code} — {mt.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Kayıt Tarihi *', 'Posting Date *')}</label>
              <input
                type="date"
                required
                className="fiori-input font-mono"
                value={postingDate}
                onChange={(e) => setPostingDate(e.target.value)}
              />
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Referans / İrsaliye', 'Reference')}</label>
              <input
                className="fiori-input font-mono"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="IRS-2026-001"
              />
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Başlık Metni', 'Header Text')}</label>
              <input
                className="fiori-input"
                value={headerText}
                onChange={(e) => setHeaderText(e.target.value)}
                placeholder={L(lang, 'Açıklama', 'Note')}
              />
            </div>
          </div>

          {/* Item Rows */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--sap-text-muted)]">
                {L(lang, 'Malzeme Kalemleri', 'Document Items')}
              </h3>
              <button
                type="button"
                onClick={addItem}
                className="text-xs font-semibold text-[var(--sap-brand-text)] inline-flex items-center gap-1 hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {L(lang, 'Kalem Ekle', 'Add Item')}
              </button>
            </div>

            {items.map((it, idx) => {
              const selectedMat = materials.find((m) => String(m.id) === it.material_id);
              return (
                <div
                  key={it.id}
                  className="p-3 rounded border border-[var(--sap-border)] bg-[var(--sap-surface-2)]/35 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-[var(--sap-text-subtle)]">
                      {L(lang, `Kalem #${idx + 1}`, `Item #${idx + 1}`)}
                      {selectedMat
                        ? ` · ${L(lang, 'Toplam Stok', 'Stock')}: ${selectedMat.stock_qty} ${selectedMat.unit} · MAP: ${formatCurrency(selectedMat.unit_price, currency, lang)}`
                        : ''}
                    </span>
                    <button
                      type="button"
                      disabled={items.length <= 1}
                      onClick={() => removeItem(it.id)}
                      className="p-1 rounded text-[var(--sap-text-muted)] hover:bg-[var(--sap-negative-bg)] hover:text-[var(--sap-negative)] disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <div className="sm:col-span-2 lg:col-span-2">
                      <label className="fiori-label">{L(lang, 'Malzeme *', 'Material *')}</label>
                      <select
                        className="fiori-input text-xs"
                        required
                        value={it.material_id}
                        onChange={(e) => {
                          const mat = materials.find((m) => String(m.id) === e.target.value);
                          updateItem(it.id, {
                            material_id: e.target.value,
                            unit_price: mat ? String(mat.unit_price ?? '') : it.unit_price,
                          });
                        }}
                      >
                        <option value="">
                          {L(lang, 'Malzeme seçin...', 'Select material...')}
                        </option>
                        {materials.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.code} — {m.name} ({m.stock_qty} {m.unit})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="fiori-label">{L(lang, 'Miktar *', 'Quantity *')}</label>
                      <input
                        type="number"
                        step="any"
                        min="0.001"
                        required
                        className="fiori-input text-xs font-mono tabular-nums"
                        value={it.quantity}
                        onChange={(e) => updateItem(it.id, { quantity: e.target.value })}
                      />
                    </div>

                    <div>
                      <label className="fiori-label">
                        {L(lang, 'Depo Yeri *', 'Storage Location *')}
                      </label>
                      <select
                        className="fiori-input text-xs font-mono"
                        required
                        value={it.storage_location}
                        onChange={(e) => updateItem(it.id, { storage_location: e.target.value })}
                      >
                        {locations.map((loc) => (
                          <option key={loc.code} value={loc.code}>
                            {loc.code} — {loc.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {needsToLoc && (
                      <div>
                        <label className="fiori-label">
                          {L(lang, 'Hedef Depo Yeri *', 'To Storage Location *')}
                        </label>
                        <select
                          className="fiori-input text-xs font-mono"
                          required
                          value={it.to_storage_location}
                          onChange={(e) =>
                            updateItem(it.id, { to_storage_location: e.target.value })
                          }
                        >
                          {locations.map((loc) => (
                            <option key={loc.code} value={loc.code}>
                              {loc.code} — {loc.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {needsUnitPrice && (
                      <div>
                        <label className="fiori-label">
                          {L(lang, `Birim Fiyat (${currency})`, `Unit Price (${currency})`)}
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="fiori-input text-xs font-mono tabular-nums"
                          value={it.unit_price}
                          onChange={(e) => updateItem(it.id, { unit_price: e.target.value })}
                        />
                      </div>
                    )}

                    {needsPo && (
                      <div>
                        <label className="fiori-label">
                          {L(lang, 'Satın Alma Siparişi (Ops.)', 'Purchase Order (Opt.)')}
                        </label>
                        <select
                          className="fiori-input text-xs font-mono"
                          value={it.po_id}
                          onChange={(e) => updateItem(it.id, { po_id: e.target.value })}
                        >
                          <option value="">{L(lang, 'Siparişsiz giriş', 'No PO')}</option>
                          {purchaseOrders.map((po) => (
                            <option key={po.id} value={po.id}>
                              {po.po_no || `PO-${po.id}`} ({po.quantity})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {needsCostCenter && (
                      <div>
                        <label className="fiori-label">
                          {L(lang, 'Masraf Yeri *', 'Cost Center *')}
                        </label>
                        <input
                          required
                          className="fiori-input text-xs font-mono"
                          value={it.cost_center}
                          onChange={(e) => updateItem(it.id, { cost_center: e.target.value })}
                          placeholder="CC-100"
                        />
                      </div>
                    )}

                    {needsOrderRef && (
                      <div>
                        <label className="fiori-label">
                          {L(lang, 'Üretim İş Emri Ref *', 'Order Ref *')}
                        </label>
                        <input
                          required
                          className="fiori-input text-xs font-mono"
                          value={it.order_ref}
                          onChange={(e) => updateItem(it.id, { order_ref: e.target.value })}
                          placeholder="10000001"
                        />
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--sap-border)]">
            <button
              type="submit"
              disabled={saving || materials.length === 0}
              className="fiori-btn-primary px-5 py-2 text-sm cursor-pointer"
            >
              {saving
                ? L(lang, 'Kaydediliyor...', 'Posting...')
                : L(lang, 'Malzeme Belgesini Kaydet', 'Post Material Document')}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
