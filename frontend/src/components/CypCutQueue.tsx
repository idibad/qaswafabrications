import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, Lock, Play } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import {
  CypCutJob,
  Invoice,
  UserRole,
  getInvoiceConfirmedPct,
} from '../types';

interface Props {
  jobs: CypCutJob[];
  invoices: Invoice[];
  role: UserRole;
  isOffline: boolean;
  onAdvanceJobStatus: (jobId: string, next: CypCutJob['productionStatus']) => void;
  onOverrideRelease: (jobId: string, reason: string) => void;
  onGoToInvoicing: () => void;
}

export const CypCutQueue: React.FC<Props> = ({
  jobs,
  invoices,
  role,
  isOffline,
  onAdvanceJobStatus,
  onOverrideRelease,
  onGoToInvoicing,
}) => {
  const { t } = useI18n();
  const [overrideTarget, setOverrideTarget] = useState<CypCutJob | null>(null);
  const [overrideReason, setOverrideReason] = useState('');

  const canOverride = role === 'SUPER_ADMIN';
  const showFinancials =
    role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'ACCOUNTANT';

  const getLinkedInvoice = (invoiceId: string) =>
    invoices.find((i) => i.id === invoiceId);

  const handleConfirmOverride = (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideTarget || overrideReason.trim().length < 6) return;
    onOverrideRelease(overrideTarget.id, overrideReason.trim());
    setOverrideTarget(null);
    setOverrideReason('');
  };

  const pendingBridgeFiles = jobs.filter(
    (j) =>
      j.releaseStatus !== 'PAYMENT_HOLD' &&
      (j.productionStatus === 'Sent to CypCut' || j.productionStatus === 'Queued')
  );
  const cuttingBridgeFiles = jobs.filter((j) => j.productionStatus === 'Cutting');
  const heldBridgeFiles = jobs.filter((j) => j.releaseStatus === 'PAYMENT_HOLD');

  // FULL PAGE: ADMIN OVERRIDE RELEASE
  if (overrideTarget) {
    const linkedInv = getLinkedInvoice(overrideTarget.invoiceId);
    const pct = linkedInv ? getInvoiceConfirmedPct(linkedInv) : 0;

    return (
      <div className="space-y-6">
        <div className="flex items-center gap-3 border-b border-[#E5ECF3] pb-4">
          <button
            type="button"
            onClick={() => {
              setOverrideTarget(null);
              setOverrideReason('');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-1.5 text-xs font-medium text-[#475D73] hover:border-[#79B3DB]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#112336]">
              Admin Override Release · {overrideTarget.jobCode}
            </h1>
            <p className="text-xs text-[#64788E]">
              Releasing below 50% confirmed deposit is permanently recorded in the Audit Log.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleConfirmOverride}
          className="max-w-2xl rounded-xl border border-[#E5ECF3] bg-white p-6"
        >
          <div className="grid gap-4 rounded-lg border border-[#EEF3F8] bg-[#FAFBFD] p-4 text-xs sm:grid-cols-3">
            <div>
              <div className="text-[#8396A8]">Client</div>
              <div className="mt-0.5 font-semibold text-[#112336]">
                {overrideTarget.clientCompany}
              </div>
            </div>
            <div>
              <div className="text-[#8396A8]">Cutting File</div>
              <div className="font-mono-tech mt-0.5 font-medium text-[#2E6FA3]">
                {overrideTarget.filename}
              </div>
            </div>
            <div>
              <div className="text-[#8396A8]">Confirmed Deposit</div>
              <div className="font-mono-tech mt-0.5 font-semibold text-amber-700">
                {pct}% (Below 50% gate)
              </div>
            </div>
          </div>

          <div className="mt-5">
            <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
              Mandatory Justification *
            </label>
            <textarea
              required
              minLength={6}
              rows={4}
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="e.g., Approved corporate credit client with signed PO on file..."
              className="w-full rounded-lg border border-[#DCE5EE] p-3 text-sm focus:border-[#4F94C4] focus:outline-none"
            />
          </div>

          <div className="mt-6 flex justify-end gap-2.5 border-t border-[#EEF3F8] pt-4">
            <button
              type="button"
              onClick={() => {
                setOverrideTarget(null);
                setOverrideReason('');
              }}
              className="rounded-lg border border-[#DCE5EE] px-4 py-2 text-xs font-medium text-[#546A80]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#2E6FA3] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1E4E79]"
            >
              Log Override &amp; Release to CypCut
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Plain Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#112336]">{t('cc.title')}</h1>
          <p className="mt-0.5 text-xs text-[#64788E]">{t('cc.sub')}</p>
        </div>
        <div className="flex items-center gap-2 text-xs text-[#546A80]">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          <span className="font-mono-tech">
            {isOffline ? 'Bridge: LAN' : 'Bridge: Connected'}
          </span>
        </div>
      </div>

      {/* Plain Scannable Job Table */}
      <div className="overflow-x-auto rounded-xl border border-[#E5ECF3] bg-white">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#EEF3F8] text-[#64788E]">
              <th className="px-5 py-3 font-medium">Job</th>
              <th className="px-5 py-3 font-medium">Client &amp; File</th>
              <th className="px-5 py-3 font-medium">Deposit</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {jobs.map((job) => {
              const inv = getLinkedInvoice(job.invoiceId);
              const pct = inv ? getInvoiceConfirmedPct(inv) : 0;
              const isHeld = job.releaseStatus === 'PAYMENT_HOLD';
              const hasPendingPayment = inv?.payments.some(
                (p) => p.confirmationStatus === 'PENDING'
              );

              return (
                <tr key={job.id} className="hover:bg-[#FAFBFD]">
                  <td className="px-5 py-4 align-middle">
                    <div className="font-mono-tech font-semibold text-[#2E6FA3]">
                      {job.jobCode}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#8396A8]">
                      {job.thicknessMm} mm · Qty {job.quantity}
                    </div>
                  </td>

                  <td className="px-5 py-4 align-middle">
                    <div className="font-semibold text-[#112336]">{job.clientCompany}</div>
                    <div className="font-mono-tech mt-0.5 text-[11px] text-[#64788E]">
                      {job.filename}
                    </div>
                    {job.overrideReason && (
                      <div className="mt-1 text-[11px] text-[#2E6FA3]">
                        Override: {job.overrideReason}
                      </div>
                    )}
                  </td>

                  <td className="px-5 py-4 align-middle">
                    <div className="flex items-center gap-2">
                      <div className="relative h-1.5 w-20 overflow-hidden rounded-full bg-[#EEF3F8]">
                        <div className="absolute top-0 bottom-0 left-1/2 w-[1px] bg-[#94A4B5]" />
                        <div
                          className={`h-full rounded-full ${
                            (showFinancials ? pct >= 50 : !isHeld) ? 'bg-[#4F94C4]' : 'bg-amber-400'
                          }`}
                          style={{ width: `${showFinancials ? pct : isHeld ? 0 : 100}%` }}
                        />
                      </div>
                      <span
                        className={`font-mono-tech text-[11px] font-semibold ${
                          (showFinancials ? pct >= 50 : !isHeld) ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {showFinancials ? `${pct}%` : isHeld ? 'Hold' : 'OK'}
                      </span>
                    </div>
                  </td>

                  <td className="px-5 py-4 align-middle">
                    {isHeld ? (
                      <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                        <Lock className="h-3.5 w-3.5" />
                        {t('cc.paymentHold')}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {job.productionStatus}
                      </span>
                    )}
                  </td>

                  <td className="px-5 py-4 text-right align-middle">
                    <div className="inline-flex items-center justify-end gap-2">
                      {isHeld ? (
                        <>
                          {showFinancials && (
                            <button
                              onClick={onGoToInvoicing}
                              className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 font-semibold text-amber-800 transition hover:bg-amber-100"
                            >
                              {hasPendingPayment ? 'Confirm Deposit' : 'Record 50%'}
                            </button>
                          )}
                          {canOverride && (
                            <button
                              onClick={() => setOverrideTarget(job)}
                              className="rounded-lg border border-[#DCE5EE] bg-white px-2.5 py-1.5 font-medium text-[#546A80] hover:border-[#79B3DB] hover:text-[#2E6FA3]"
                            >
                              Override
                            </button>
                          )}
                          {!showFinancials && !canOverride && (
                            <span className="text-[#8396A8]">{t('cc.locked')}</span>
                          )}
                        </>
                      ) : job.productionStatus === 'Sent to CypCut' ? (
                        <button
                          onClick={() => onAdvanceJobStatus(job.id, 'Cutting')}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#2E6FA3] px-3 py-1.5 font-semibold text-white transition hover:bg-[#1E4E79]"
                        >
                          <Play className="h-3 w-3" />
                          {t('cc.open')}
                        </button>
                      ) : job.productionStatus === 'Cutting' ? (
                        <button
                          onClick={() => onAdvanceJobStatus(job.id, 'Completed')}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
                        >
                          {t('cc.complete')}
                        </button>
                      ) : (
                        <span className="text-[#8396A8]">Done</span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Plain Compact Bridge Storage Summary */}
      <div className="rounded-xl border border-[#E5ECF3] bg-white p-5">
        <div className="mb-3 flex items-center justify-between text-xs">
          <span className="font-semibold text-[#112336]">{t('cc.folders')}</span>
          <span className="text-[#8396A8]">
            Stored on Main Server · Direct Share or Temp Local (auto-deleted on complete/hold)
          </span>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {[
            { path: 'Main Server Vault (Ready)', items: pendingBridgeFiles },
            { path: 'Open in CypCut (Active)', items: cuttingBridgeFiles },
            { path: 'Held on Server (<50% Deposit)', items: heldBridgeFiles },
          ].map((dir) => (
            <div
              key={dir.path}
              className="rounded-lg border border-[#EEF3F8] bg-[#FAFBFD] p-3"
            >
              <div className="font-mono-tech text-[11px] font-medium text-[#546A80]">
                {dir.path}
              </div>
              <div className="mt-1.5 space-y-1">
                {dir.items.length === 0 ? (
                  <div className="font-mono-tech text-[11px] text-[#94A4B5]">Empty</div>
                ) : (
                  dir.items.map((f) => (
                    <div
                      key={f.id}
                      className="truncate font-mono-tech text-[11px] font-medium text-[#112336]"
                    >
                      {f.filename}
                    </div>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
