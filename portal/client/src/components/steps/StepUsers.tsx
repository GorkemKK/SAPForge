import { useState } from 'react';
import { AlertCircle, Eye, EyeOff, KeyRound, Plus, Trash2 } from 'lucide-react';
import type { InitialUserConfig, SapForgeConfig, UserRole } from '../../types';
import { ROLES_META } from '../../data/presets';
import type { UiDictionary } from '../../i18n';

interface StepUsersProps {
  config: SapForgeConfig;
  t: UiDictionary;
  errors: string[];
  onChange: (updater: (prev: SapForgeConfig) => SapForgeConfig) => void;
  onNotify: (type: 'error' | 'success', title: string, description?: string) => void;
}

const INPUT_CLS =
  'w-full px-3.5 py-2.5 rounded-lg border border-[#DDD8CE] bg-[#FAF9F6] text-[13px] text-[#191816] focus:outline-none focus:bg-white focus:border-[#1E3A2F] focus:ring-2 focus:ring-[#1E3A2F]/10 transition-colors';

function generateStrongPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const specials = '!@#$%&*';
  let out = '';
  for (let i = 0; i < 10; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  out += specials[Math.floor(Math.random() * specials.length)];
  out += Math.floor(10 + Math.random() * 89);
  return out;
}

export function StepUsers({ config, t, errors, onChange, onNotify }: StepUsersProps) {
  const [visiblePasswords, setVisiblePasswords] = useState<Record<number, boolean>>({ 0: false });

  const adminUser = config.users[0];
  const extraUsers = config.users.slice(1);

  const updateUser = (index: number, patch: Partial<InitialUserConfig>) => {
    onChange((prev) => ({
      ...prev,
      users: prev.users.map((u, i) => (i === index ? { ...u, ...patch } : u)),
    }));
  };

  const togglePw = (index: number) => {
    setVisiblePasswords((prev) => ({ ...prev, [index]: !prev[index] }));
  };

  const handleAddUser = () => {
    const slugDomain = (config.company.slug || 'company').replace(/-/g, '') + '.com';
    const nextIdx = config.users.length;
    const defaultRole: UserRole =
      config.modules.includes('SD') && !config.users.some((u) => u.role === 'SD_USER')
        ? 'SD_USER'
        : config.modules.includes('MM') && !config.users.some((u) => u.role === 'MM_USER')
          ? 'MM_USER'
          : 'VIEWER';

    const newUser: InitialUserConfig = {
      name: '',
      email: `user${nextIdx}@${slugDomain}`,
      password: generateStrongPassword(),
      role: defaultRole,
      department: t.step3.defaultDept,
    };

    onChange((prev) => ({ ...prev, users: [...prev.users, newUser] }));
    setVisiblePasswords((prev) => ({ ...prev, [nextIdx]: true }));
    onNotify('success', t.step3.userAddedTitle, t.step3.userAddedDesc);
  };

  const handleRemoveUser = (index: number) => {
    if (index === 0) return;
    onChange((prev) => ({
      ...prev,
      users: prev.users.filter((_, i) => i !== index),
    }));
  };

  return (
    <div className="space-y-8 animate-fade-in">
      {errors.length > 0 && (
        <div className="rounded-xl border border-[#EBC7C4] bg-[#FCEEEB] px-4 py-3 flex items-start gap-2.5 text-[12.5px] text-[#8A2922]">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#B53D35]" />
          <div className="space-y-0.5">
            {errors.map((err, i) => (
              <p key={i} className="font-medium">
                {err}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Primary ADMIN */}
      {adminUser && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#EFECE5]">
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#858178]">
                {t.step3.adminTitle}
              </h3>
              <p className="text-[12px] text-[#858178] mt-1">{t.step3.adminSub}</p>
            </div>
            <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full bg-[#1E3A2F] text-white shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-[#8AD1AE]" />
              ADMIN
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-medium text-[#5E5B54] mb-1.5">
                {t.step3.fullName} <span className="text-[#B53D35]">*</span>
              </label>
              <input
                type="text"
                value={adminUser.name}
                onChange={(e) => updateUser(0, { name: e.target.value })}
                placeholder={t.step3.fullNamePlaceholder}
                className={INPUT_CLS}
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#5E5B54] mb-1.5">
                {t.step3.department}
              </label>
              <input
                type="text"
                value={adminUser.department}
                onChange={(e) => updateUser(0, { department: e.target.value })}
                placeholder={t.step3.departmentPlaceholder}
                className={INPUT_CLS}
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#5E5B54] mb-1.5">
                {t.step3.emailLogin} <span className="text-[#B53D35]">*</span>
              </label>
              <input
                type="email"
                value={adminUser.email}
                onChange={(e) => updateUser(0, { email: e.target.value })}
                placeholder="admin@company.com"
                className={`${INPUT_CLS} font-mono`}
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#5E5B54] mb-1.5">
                {t.step3.initialPassword} <span className="text-[#B53D35]">*</span>
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    type={visiblePasswords[0] ? 'text' : 'password'}
                    value={adminUser.password}
                    onChange={(e) => updateUser(0, { password: e.target.value })}
                    className={`${INPUT_CLS} pr-9 font-mono`}
                  />
                  <button
                    type="button"
                    onClick={() => togglePw(0)}
                    aria-label={t.step3.showHidePw}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#858178] hover:text-[#191816]"
                  >
                    {visiblePasswords[0] ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
                <button
                  type="button"
                  title={t.step3.generatePw}
                  onClick={() => {
                    updateUser(0, { password: generateStrongPassword() });
                    setVisiblePasswords((p) => ({ ...p, 0: true }));
                  }}
                  className="p-2.5 rounded-lg border border-[#DDD8CE] bg-[#FAF9F6] text-[#5E5B54] hover:bg-white hover:text-[#191816] shrink-0 transition-colors"
                >
                  <KeyRound className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <p className="text-[11.5px] text-[#858178] leading-relaxed">{t.step3.pwSecurityNote}</p>
        </section>
      )}

      {/* Extra Users */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#EFECE5]">
          <div className="flex items-center gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#858178]">
              {t.step3.extraUsersTitle}
            </h3>
            <span className="font-mono text-[11px] text-[#858178] tabular-nums">
              {extraUsers.length}
            </span>
          </div>
          <button
            type="button"
            onClick={handleAddUser}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold text-white bg-[#1E3A2F] hover:bg-[#162C24] transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            {t.step3.addUser}
          </button>
        </div>

        {extraUsers.length === 0 ? (
          <p className="text-[12.5px] text-[#858178] py-4 border-b border-[#EFECE5]">
            {t.step3.noExtraUsers}
          </p>
        ) : (
          <div className="divide-y divide-[#EFECE5] border-b border-[#EFECE5]">
            {extraUsers.map((user, relIdx) => {
              const idx = relIdx + 1;
              const roleText = t.step3.roles[user.role];
              return (
                <div key={idx} className="py-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-[#858178]">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-[#EFECE5] text-[#191816]">
                        {user.role}
                      </span>
                      <span className="text-[11.5px] text-[#858178]">{roleText?.description}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveUser(idx)}
                      title={t.step3.removeUserTitle}
                      className="p-1 rounded-md text-[#858178] hover:text-[#B53D35] hover:bg-[#FCEEEB]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-3">
                      <input
                        type="text"
                        value={user.name}
                        onChange={(e) => updateUser(idx, { name: e.target.value })}
                        placeholder={t.step3.fullNamePlaceholder}
                        className="w-full px-3 py-2 rounded-lg border border-[#DDD8CE] bg-[#FAF9F6] text-[12.5px] focus:outline-none focus:bg-white focus:border-[#1E3A2F]"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <input
                        type="email"
                        value={user.email}
                        onChange={(e) => updateUser(idx, { email: e.target.value })}
                        placeholder={t.step3.emailLogin}
                        className="w-full px-3 py-2 rounded-lg border border-[#DDD8CE] bg-[#FAF9F6] text-[12px] font-mono focus:outline-none focus:bg-white focus:border-[#1E3A2F]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <select
                        value={user.role}
                        onChange={(e) => updateUser(idx, { role: e.target.value as UserRole })}
                        className="w-full px-2.5 py-2 rounded-lg border border-[#DDD8CE] bg-[#FAF9F6] text-[12px] font-mono focus:outline-none focus:bg-white focus:border-[#1E3A2F]"
                      >
                        {ROLES_META.filter((r) => r.value !== 'ADMIN').map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.value}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <div className="relative">
                        <input
                          type={visiblePasswords[idx] ? 'text' : 'password'}
                          value={user.password}
                          onChange={(e) => updateUser(idx, { password: e.target.value })}
                          className="w-full px-3 py-2 pr-8 rounded-lg border border-[#DDD8CE] bg-[#FAF9F6] text-[12px] font-mono focus:outline-none focus:bg-white focus:border-[#1E3A2F]"
                        />
                        <button
                          type="button"
                          onClick={() => togglePw(idx)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#858178] hover:text-[#191816]"
                        >
                          {visiblePasswords[idx] ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
