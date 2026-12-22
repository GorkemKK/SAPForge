import { AlertCircle, AlertTriangle, Check, ExternalLink } from 'lucide-react';
import type { DbType, SapForgeConfig, TargetOS } from '../../types';
import type { UiDictionary } from '../../i18n';
import type { SystemCheckResult } from '../../api';

interface StepDeploymentProps {
  config: SapForgeConfig;
  t: UiDictionary;
  systemCheck: SystemCheckResult | null;
  errors: string[];
  onChange: (updater: (prev: SapForgeConfig) => SapForgeConfig) => void;
}

const DOCKER_DOWNLOAD_URL = 'https://www.docker.com/products/docker-desktop/';

export function StepDeployment({ config, t, systemCheck, errors, onChange }: StepDeploymentProps) {
  const { dbType, targetOs, port, includeDemoData } = config.deployment;

  const setDb = (next: DbType) => {
    onChange((prev) => ({
      ...prev,
      deployment: { ...prev.deployment, dbType: next },
    }));
  };

  const setOs = (next: TargetOS) => {
    onChange((prev) => ({
      ...prev,
      deployment: { ...prev.deployment, targetOs: next },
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

      {/* Database Comparison */}
      <section className="space-y-3">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#858178] pb-2.5 border-b border-[#EFECE5]">
          {t.step4.dbSectionTitle}
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {/* SQLite */}
          <button
            type="button"
            onClick={() => setDb('sqlite')}
            className={`text-left rounded-xl border p-5 transition-all flex flex-col ${
              dbType === 'sqlite'
                ? 'bg-white border-[#1E3A2F] ring-1 ring-[#1E3A2F]/20 shadow-[0_1px_3px_rgba(24,23,21,0.05)]'
                : 'bg-[#FAF9F6] border-[#E5E1D8] hover:bg-white hover:border-[#D4CEC2]'
            }`}
          >
            <div className="flex items-start justify-between gap-2 mb-3">
              <div>
                <p className="text-[15px] font-semibold text-[#191816]">{t.step4.sqliteTitle}</p>
                <p className="text-[11.5px] text-[#858178] mt-0.5">{t.step4.sqliteBadge}</p>
              </div>
              <div
                className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                  dbType === 'sqlite'
                    ? 'bg-[#1E3A2F] text-white'
                    : 'border border-[#D4CEC2] text-transparent'
                }`}
              >
                <Check className="w-3 h-3 stroke-[3]" />
              </div>
            </div>

            {(!systemCheck || systemCheck.sqliteReady) && (
              <div className="mb-3 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#2F6F4E] bg-[#EDF5F0] border border-[#D3E3D9] px-2.5 py-0.5 rounded-full self-start">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2F6F4E]" />
                <span>{t.step4.sqliteReadyBadge(systemCheck?.nodeVersion)}</span>
              </div>
            )}

            <p className="text-[12.5px] text-[#5E5B54] leading-relaxed mb-3.5">
              {t.step4.sqliteDesc}
            </p>

            <ul className="mt-auto pt-3 border-t border-[#EFECE5] space-y-1.5 text-[11.5px] text-[#5E5B54]">
              <li className="flex items-center gap-2">
                <span className="w-1 h-1 rounded-full bg-[#1E3A2F] shrink-0" />
                {t.step4.sqlitePro1}
              </li>
              <li className="flex items-center gap-2">
                <span className="w-1 h-1 rounded-full bg-[#1E3A2F] shrink-0" />
                {t.step4.sqlitePro2}
              </li>
              <li className="font-mono text-[10.5px] text-[#858178] pt-0.5">{t.step4.sqliteReq}</li>
            </ul>
          </button>

          {/* PostgreSQL */}
          <button
            type="button"
            onClick={() => setDb('postgres')}
            className={`text-left rounded-xl border p-5 transition-all flex flex-col ${
              dbType === 'postgres'
                ? 'bg-white border-[#1E3A2F] ring-1 ring-[#1E3A2F]/20 shadow-[0_1px_3px_rgba(24,23,21,0.05)]'
                : 'bg-[#FAF9F6] border-[#E5E1D8] hover:bg-white hover:border-[#D4CEC2]'
            }`}
          >
            <div className="flex items-start justify-between gap-2 mb-3">
              <div>
                <p className="text-[15px] font-semibold text-[#191816]">{t.step4.pgTitle}</p>
                <p className="text-[11.5px] text-[#858178] mt-0.5">{t.step4.pgBadge}</p>
              </div>
              <div
                className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                  dbType === 'postgres'
                    ? 'bg-[#1E3A2F] text-white'
                    : 'border border-[#D4CEC2] text-transparent'
                }`}
              >
                <Check className="w-3 h-3 stroke-[3]" />
              </div>
            </div>

            {systemCheck && !systemCheck.dockerInstalled && (
              <div className="mb-3 rounded-lg border border-[#E8C99A] bg-[#FBF3E8] px-3 py-2 text-[11px] text-[#784514] space-y-1">
                <div className="flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-[#A15C1C] shrink-0 mt-0.5" />
                  <p className="font-semibold">{t.step4.pgDockerMissingTitle}</p>
                </div>
                <p className="leading-snug opacity-90">{t.step4.pgDockerMissingBody}</p>
                <a
                  href={DOCKER_DOWNLOAD_URL}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1 font-semibold text-[#A15C1C] hover:underline"
                >
                  {t.step4.pgDockerDownloadLink}
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}

            {systemCheck && systemCheck.dockerInstalled && !systemCheck.dockerRunning && (
              <div className="mb-3 rounded-lg border border-[#E8C99A] bg-[#FBF3E8] px-3 py-2 text-[11px] text-[#784514] flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-[#A15C1C] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">{t.step4.pgDockerStoppedTitle}</p>
                  <p className="opacity-90">{t.step4.pgDockerStoppedBody}</p>
                </div>
              </div>
            )}

            {systemCheck && systemCheck.dockerInstalled && systemCheck.dockerRunning && (
              <div className="mb-3 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#2F6F4E] bg-[#EDF5F0] border border-[#D3E3D9] px-2.5 py-0.5 rounded-full self-start">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2F6F4E]" />
                <span>{t.step4.pgDockerReadyBadge}</span>
              </div>
            )}

            <p className="text-[12.5px] text-[#5E5B54] leading-relaxed mb-3.5">{t.step4.pgDesc}</p>

            <ul className="mt-auto pt-3 border-t border-[#EFECE5] space-y-1.5 text-[11.5px] text-[#5E5B54]">
              <li className="flex items-center gap-2">
                <span className="w-1 h-1 rounded-full bg-[#A15C1C] shrink-0" />
                {t.step4.pgPro1}
              </li>
              <li className="flex items-center gap-2">
                <span className="w-1 h-1 rounded-full bg-[#A15C1C] shrink-0" />
                {t.step4.pgPro2}
              </li>
              <li className="font-mono text-[10.5px] text-[#858178] pt-0.5">{t.step4.pgReq}</li>
            </ul>
          </button>
        </div>
      </section>

      {/* Target OS */}
      <section className="space-y-3">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#858178] pb-2.5 border-b border-[#EFECE5]">
          {t.step4.targetOsTitle}
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {(
            [
              { id: 'windows', title: t.step4.osWindowsTitle, sub: t.step4.osWindowsSub },
              { id: 'unix', title: t.step4.osUnixTitle, sub: t.step4.osUnixSub },
              { id: 'both', title: t.step4.osBothTitle, sub: t.step4.osBothSub },
            ] as const
          ).map((item) => {
            const active = targetOs === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setOs(item.id)}
                className={`px-4 py-3 rounded-xl border text-left transition-all ${
                  active
                    ? 'bg-white border-[#1E3A2F] ring-1 ring-[#1E3A2F]/20'
                    : 'bg-[#FAF9F6] border-[#E5E1D8] hover:bg-white hover:border-[#D4CEC2]'
                }`}
              >
                <p className="text-[13px] font-semibold text-[#191816]">{item.title}</p>
                <p className="font-mono text-[10.5px] text-[#858178] mt-0.5">{item.sub}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Port & Demo Data */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-[#EFECE5]">
        <div>
          <label className="block text-[12.5px] font-semibold text-[#191816] mb-1">
            {t.step4.portTitle}
          </label>
          <p className="text-[11.5px] text-[#858178] mb-2.5">
            {t.step4.portSub}{' '}
            <code className="font-mono text-[#191816]">http://localhost:{port}</code>
          </p>
          <input
            type="number"
            min={1024}
            max={65535}
            value={port}
            onChange={(e) =>
              onChange((prev) => ({
                ...prev,
                deployment: {
                  ...prev.deployment,
                  port: Number(e.target.value) || 4000,
                },
              }))
            }
            className="w-32 px-3.5 py-2 rounded-lg border border-[#DDD8CE] bg-[#FAF9F6] text-[13px] font-mono tabular-nums focus:outline-none focus:bg-white focus:border-[#1E3A2F]"
          />
        </div>

        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[12.5px] font-semibold text-[#191816]">{t.step4.demoTitle}</p>
            <p className="text-[11.5px] text-[#858178] leading-snug">{t.step4.demoDesc}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={includeDemoData}
            onClick={() =>
              onChange((prev) => ({
                ...prev,
                deployment: {
                  ...prev.deployment,
                  includeDemoData: !prev.deployment.includeDemoData,
                },
              }))
            }
            className={`relative w-11 h-6 rounded-full transition-colors shrink-0 mt-0.5 ${
              includeDemoData ? 'bg-[#1E3A2F]' : 'bg-[#D4CEC2]'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                includeDemoData ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </section>
    </div>
  );
}
