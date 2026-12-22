import { useCallback, useEffect, useState } from 'react';
import { Calendar, Check, Edit3, History, Plus, Trash2, Users, X } from 'lucide-react';
import { api, unwrapArray } from '../../api';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatDate, L } from '../../i18n';
import type { Employee, LeaveRequest, LeaveStatus } from '../../types';
import { ChangeHistoryDrawer } from '../../components/ui/ChangeHistoryDrawer';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';

const EMPTY_EMP = {
  emp_no: '',
  full_name: '',
  email: '',
  department: '',
  position: '',
  salary: 0,
  start_date: new Date().toISOString().slice(0, 10),
  status: 'ACTIVE',
};

export function PA30HRPage() {
  const { lang, currency, notify } = useApp();
  const [tab, setTab] = useState<'employees' | 'leaves'>('employees');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const [empModal, setEmpModal] = useState(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Employee | null>(null);
  const [empForm, setEmpForm] = useState({ ...EMPTY_EMP });

  const [leaveModal, setLeaveModal] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    employee_id: '',
    leave_type: 'ANNUAL',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date().toISOString().slice(0, 10),
    reason: '',
  });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [eRes, lRes] = await Promise.all([
        api.get('/api/hr/employees'),
        api.get('/api/hr/leaves'),
      ]);
      setEmployees(unwrapArray<Employee>(eRes));
      setLeaves(unwrapArray<LeaveRequest>(lRes));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Load error', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const empMap = new Map(employees.map((e) => [e.id, e]));

  const saveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { ...empForm, salary: Number(empForm.salary) };
      if (editingEmp) {
        await api.put(`/api/hr/employees/${editingEmp.id}`, payload);
        notify(L(lang, 'Personel güncellendi.', 'Employee updated.'));
      } else {
        await api.post('/api/hr/employees', payload);
        notify(L(lang, 'Personel eklendi.', 'Employee added.'));
      }
      setEmpModal(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save error', 'error');
    } finally {
      setSaving(false);
    }
  };

  const deleteEmployee = async (emp: Employee) => {
    if (!window.confirm(L(lang, `${emp.full_name} silinsin mi?`, `Delete ${emp.full_name}?`)))
      return;
    try {
      await api.del(`/api/hr/employees/${emp.id}`);
      notify(L(lang, 'Personel silindi.', 'Employee deleted.'));
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete error', 'error');
    }
  };

  const saveLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/api/hr/leaves', {
        ...leaveForm,
        employee_id: Number(leaveForm.employee_id),
      });
      notify(L(lang, 'İzin talebi oluşturuldu.', 'Leave request submitted.'));
      setLeaveModal(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save error', 'error');
    } finally {
      setSaving(false);
    }
  };

  const updateLeaveStatus = async (req: LeaveRequest, status: LeaveStatus) => {
    try {
      await api.patch(`/api/hr/leaves/${req.id}/status`, { status });
      notify(L(lang, 'İzin durumu güncellendi.', 'Leave status updated.'));
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Status update error', 'error');
    }
  };

  const empCols: ColumnDef<Employee>[] = [
    {
      key: 'emp_no',
      header: L(lang, 'Sicil No', 'Emp No'),
      render: (r) => (
        <span className="font-mono text-xs font-bold text-[var(--sap-brand-text)]">{r.emp_no}</span>
      ),
    },
    {
      key: 'full_name',
      header: L(lang, 'Ad Soyad', 'Full Name'),
      render: (r) => (
        <div>
          <div className="font-semibold">{r.full_name}</div>
          <div className="text-xs text-[var(--sap-text-subtle)]">{r.email}</div>
        </div>
      ),
    },
    { key: 'department', header: L(lang, 'Departman', 'Department') },
    { key: 'position', header: L(lang, 'Pozisyon', 'Position') },
    {
      key: 'salary',
      header: L(lang, 'Maaş', 'Salary'),
      align: 'right',
      sortValue: (r) => Number(r.salary || 0),
      render: (r) => (
        <span className="tabular-nums font-medium">{formatCurrency(r.salary, currency, lang)}</span>
      ),
    },
    {
      key: 'start_date',
      header: L(lang, 'İşe Giriş', 'Start Date'),
      render: (r) => (
        <span className="text-xs text-[var(--sap-text-muted)]">
          {formatDate(r.start_date, lang)}
        </span>
      ),
    },
    {
      key: 'status',
      header: L(lang, 'Durum', 'Status'),
      render: (r) => <StatusBadge status={r.status || 'ACTIVE'} lang={lang} />,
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
            onClick={() => {
              setEditingEmp(r);
              setEmpForm({
                emp_no: r.emp_no || '',
                full_name: r.full_name || '',
                email: r.email || '',
                department: r.department || '',
                position: r.position || '',
                salary: Number(r.salary || 0),
                start_date: r.start_date ? String(r.start_date).slice(0, 10) : '',
                status: r.status || 'ACTIVE',
              });
              setEmpModal(true);
            }}
            className="p-1.5 rounded text-[var(--sap-text-muted)] hover:bg-[var(--sap-brand-soft)] hover:text-[var(--sap-brand-text)] cursor-pointer"
            title={L(lang, 'Düzenle', 'Edit')}
          >
            <Edit3 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => void deleteEmployee(r)}
            className="p-1.5 rounded text-[var(--sap-text-muted)] hover:bg-[var(--sap-negative-bg)] hover:text-[var(--sap-negative)] cursor-pointer"
            title={L(lang, 'Sil', 'Delete')}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  const leaveCols: ColumnDef<LeaveRequest>[] = [
    {
      key: 'employee_id',
      header: L(lang, 'Personel', 'Employee'),
      render: (r) => {
        const emp = empMap.get(r.employee_id);
        return (
          <div>
            <div className="font-semibold">
              {r.employee_name || emp?.full_name || `#${r.employee_id}`}
            </div>
            <div className="font-mono text-[10px] text-[var(--sap-text-subtle)]">
              {r.emp_no || emp?.emp_no || ''}
            </div>
          </div>
        );
      },
    },
    { key: 'leave_type', header: L(lang, 'İzin Türü', 'Type') },
    {
      key: 'start_date',
      header: L(lang, 'Başlangıç', 'Start'),
      render: (r) => <span className="text-xs">{formatDate(r.start_date, lang)}</span>,
    },
    {
      key: 'end_date',
      header: L(lang, 'Bitiş', 'End'),
      render: (r) => <span className="text-xs">{formatDate(r.end_date, lang)}</span>,
    },
    { key: 'reason', header: L(lang, 'Açıklama', 'Reason') },
    {
      key: 'status',
      header: L(lang, 'Durum', 'Status'),
      render: (r) => <StatusBadge status={r.status} lang={lang} />,
    },
    {
      key: 'actions',
      header: L(lang, 'İşlem', 'Actions'),
      align: 'right',
      render: (r) =>
        r.status === 'PENDING' ? (
          <div className="inline-flex items-center gap-1 justify-end">
            <button
              type="button"
              onClick={() => void updateLeaveStatus(r, 'APPROVED')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold bg-[var(--sap-positive-bg)] text-[var(--sap-positive)] cursor-pointer"
            >
              <Check className="w-3 h-3" />
              {L(lang, 'Onayla', 'Approve')}
            </button>
            <button
              type="button"
              onClick={() => void updateLeaveStatus(r, 'REJECTED')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold bg-[var(--sap-negative-bg)] text-[var(--sap-negative)] cursor-pointer"
            >
              <X className="w-3 h-3" />
              {L(lang, 'Reddet', 'Reject')}
            </button>
          </div>
        ) : r.status === 'APPROVED' || r.status === 'REJECTED' ? (
          <div className="inline-flex items-center gap-1 justify-end">
            <button
              type="button"
              onClick={() => void updateLeaveStatus(r, 'PENDING')}
              className="px-2 py-1 rounded text-xs font-medium bg-[var(--sap-critical-bg)] text-[var(--sap-critical)] hover:opacity-85 cursor-pointer"
            >
              {L(lang, 'Beklemeye Al', 'Set Pending')}
            </button>
            <button
              type="button"
              onClick={() => void updateLeaveStatus(r, 'CANCELLED')}
              className="px-2 py-1 rounded text-xs font-medium bg-[var(--sap-negative-bg)] text-[var(--sap-negative)] hover:opacity-85 cursor-pointer"
            >
              {L(lang, 'İptal Et', 'Cancel')}
            </button>
          </div>
        ) : (
          <span className="text-xs text-[var(--sap-text-subtle)]">—</span>
        ),
    },
  ];

  const pendingCount = leaves.filter((l) => l.status === 'PENDING').length;

  return (
    <div className="space-y-4">
      <PageHeader
        tcode="PA30"
        title={L(lang, 'Personel & İzin Yönetimi', 'Employees & Leave Requests')}
        subtitle={L(
          lang,
          'Çalışan ana kayıtları, departman dağılımı ve izin onay iş akışları',
          'Employee master records and leave request approval workflow'
        )}
        actions={
          tab === 'employees' ? (
            <button
              type="button"
              onClick={() => {
                setEditingEmp(null);
                setEmpForm({
                  ...EMPTY_EMP,
                  emp_no: `EMP-${String(employees.length + 101).padStart(4, '0')}`,
                });
                setEmpModal(true);
              }}
              className="fiori-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {L(lang, 'Yeni Personel', 'New Employee')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setLeaveForm({
                  employee_id: employees[0]?.id ? String(employees[0].id) : '',
                  leave_type: 'ANNUAL',
                  start_date: new Date().toISOString().slice(0, 10),
                  end_date: new Date().toISOString().slice(0, 10),
                  reason: '',
                });
                setLeaveModal(true);
              }}
              className="fiori-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {L(lang, 'İzin Talebi', 'New Leave')}
            </button>
          )
        }
      />

      {/* Tabs */}
      <div className="inline-flex p-1 rounded-xl bg-[var(--sap-surface-2)] border border-[var(--sap-border)]">
        <button
          type="button"
          onClick={() => setTab('employees')}
          className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
            tab === 'employees'
              ? 'bg-[var(--sap-surface)] text-[var(--sap-brand-text)] shadow-sm'
              : 'text-[var(--sap-text-muted)]'
          }`}
        >
          <Users className="w-4 h-4" />
          {L(lang, `Personeller (${employees.length})`, `Employees (${employees.length})`)}
        </button>
        <button
          type="button"
          onClick={() => setTab('leaves')}
          className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
            tab === 'leaves'
              ? 'bg-[var(--sap-surface)] text-[var(--sap-brand-text)] shadow-sm'
              : 'text-[var(--sap-text-muted)]'
          }`}
        >
          <Calendar className="w-4 h-4" />
          {L(
            lang,
            `İzin Talepleri (${pendingCount} bekliyor)`,
            `Leave Requests (${pendingCount} pending)`
          )}
        </button>
      </div>

      {tab === 'employees' ? (
        <DataTable
          data={employees}
          columns={empCols}
          rowKey={(r) => r.id}
          lang={lang}
          loading={loading}
          exportFilename="pa30-employees"
        />
      ) : (
        <DataTable
          data={leaves}
          columns={leaveCols}
          rowKey={(r) => r.id}
          lang={lang}
          loading={loading}
          exportFilename="pa30-leaves"
        />
      )}

      {/* Employee Modal */}
      <Modal
        open={empModal}
        onClose={() => setEmpModal(false)}
        title={
          editingEmp
            ? L(
                lang,
                `Personel Düzenle — ${editingEmp.emp_no}`,
                `Edit Employee — ${editingEmp.emp_no}`
              )
            : L(lang, 'Yeni Personel (PA30)', 'New Employee (PA30)')
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setEmpModal(false)}
              className="fiori-btn-secondary px-4 py-2 text-sm cursor-pointer"
            >
              {L(lang, 'Vazgeç', 'Cancel')}
            </button>
            <button
              type="submit"
              form="pa30-emp-form"
              disabled={saving}
              className="fiori-btn-primary px-5 py-2 text-sm cursor-pointer"
            >
              {saving ? L(lang, 'Kaydediliyor...', 'Saving...') : L(lang, 'Kaydet', 'Save')}
            </button>
          </>
        }
      >
        <form
          id="pa30-emp-form"
          onSubmit={saveEmployee}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <div>
            <label className="fiori-label">{L(lang, 'Sicil No *', 'Emp No *')}</label>
            <input
              className="fiori-input font-mono"
              required
              value={empForm.emp_no}
              onChange={(e) => setEmpForm({ ...empForm, emp_no: e.target.value })}
            />
          </div>
          <div>
            <label className="fiori-label">{L(lang, 'Ad Soyad *', 'Full Name *')}</label>
            <input
              className="fiori-input"
              required
              value={empForm.full_name}
              onChange={(e) => setEmpForm({ ...empForm, full_name: e.target.value })}
            />
          </div>
          <div>
            <label className="fiori-label">{L(lang, 'E-posta', 'Email')}</label>
            <input
              type="email"
              className="fiori-input"
              value={empForm.email}
              onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })}
            />
          </div>
          <div>
            <label className="fiori-label">{L(lang, 'Departman', 'Department')}</label>
            <input
              className="fiori-input"
              value={empForm.department}
              onChange={(e) => setEmpForm({ ...empForm, department: e.target.value })}
            />
          </div>
          <div>
            <label className="fiori-label">{L(lang, 'Pozisyon', 'Position')}</label>
            <input
              className="fiori-input"
              value={empForm.position}
              onChange={(e) => setEmpForm({ ...empForm, position: e.target.value })}
            />
          </div>
          <div>
            <label className="fiori-label">
              {L(lang, `Maaş (${currency})`, `Salary (${currency})`)}
            </label>
            <input
              type="number"
              step="0.01"
              className="fiori-input tabular-nums"
              value={empForm.salary}
              onChange={(e) => setEmpForm({ ...empForm, salary: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="fiori-label">{L(lang, 'İşe Giriş Tarihi', 'Start Date')}</label>
            <input
              type="date"
              className="fiori-input"
              value={empForm.start_date}
              onChange={(e) => setEmpForm({ ...empForm, start_date: e.target.value })}
            />
          </div>
          <div>
            <label className="fiori-label">{L(lang, 'Durum', 'Status')}</label>
            <select
              className="fiori-input"
              value={empForm.status}
              onChange={(e) => setEmpForm({ ...empForm, status: e.target.value })}
            >
              <option value="ACTIVE">{L(lang, 'Aktif', 'Active')}</option>
              <option value="ON_LEAVE">{L(lang, 'İzinde', 'On Leave')}</option>
              <option value="INACTIVE">{L(lang, 'Pasif', 'Inactive')}</option>
            </select>
          </div>
        </form>
      </Modal>

      {/* Leave Modal */}
      <Modal
        open={leaveModal}
        onClose={() => setLeaveModal(false)}
        title={L(lang, 'Yeni İzin Talebi', 'New Leave Request')}
        footer={
          <>
            <button
              type="button"
              onClick={() => setLeaveModal(false)}
              className="fiori-btn-secondary px-4 py-2 text-sm cursor-pointer"
            >
              {L(lang, 'Vazgeç', 'Cancel')}
            </button>
            <button
              type="submit"
              form="pa30-leave-form"
              disabled={saving}
              className="fiori-btn-primary px-5 py-2 text-sm cursor-pointer"
            >
              {saving
                ? L(lang, 'Gönderiliyor...', 'Submitting...')
                : L(lang, 'Talep Oluştur', 'Submit')}
            </button>
          </>
        }
      >
        <form id="pa30-leave-form" onSubmit={saveLeave} className="space-y-3">
          <div>
            <label className="fiori-label">{L(lang, 'Personel *', 'Employee *')}</label>
            <select
              className="fiori-input"
              required
              value={leaveForm.employee_id}
              onChange={(e) => setLeaveForm({ ...leaveForm, employee_id: e.target.value })}
            >
              <option value="">{L(lang, 'Personel seçin...', 'Select employee...')}</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.emp_no} — {e.full_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="fiori-label">{L(lang, 'İzin Türü', 'Leave Type')}</label>
            <select
              className="fiori-input"
              value={leaveForm.leave_type}
              onChange={(e) => setLeaveForm({ ...leaveForm, leave_type: e.target.value })}
            >
              <option value="ANNUAL">{L(lang, 'Yıllık İzin', 'Annual Leave')}</option>
              <option value="SICK">{L(lang, 'Hastalık / Rapor', 'Sick Leave')}</option>
              <option value="PERSONAL">{L(lang, 'Mazeret İzni', 'Personal Leave')}</option>
              <option value="REMOTE">{L(lang, 'Uzaktan Çalışma', 'Remote Work')}</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="fiori-label">{L(lang, 'Başlangıç *', 'Start *')}</label>
              <input
                type="date"
                className="fiori-input"
                required
                value={leaveForm.start_date}
                onChange={(e) => setLeaveForm({ ...leaveForm, start_date: e.target.value })}
              />
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Bitiş *', 'End *')}</label>
              <input
                type="date"
                className="fiori-input"
                required
                value={leaveForm.end_date}
                onChange={(e) => setLeaveForm({ ...leaveForm, end_date: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="fiori-label">{L(lang, 'Açıklama', 'Reason')}</label>
            <textarea
              className="fiori-input"
              rows={2}
              value={leaveForm.reason}
              onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
            />
          </div>
        </form>
      </Modal>

      <ChangeHistoryDrawer
        open={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        objectClass="employee"
        objectId={historyTarget?.id ?? null}
        title={historyTarget ? `${historyTarget.emp_no} — ${historyTarget.full_name}` : undefined}
      />
    </div>
  );
}
