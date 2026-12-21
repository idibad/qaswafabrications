import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Cpu,
  Lock,
  Play,
  Plus,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  Usb,
} from 'lucide-react';
import { useI18n } from '../lib/i18n';
import {
  CypCutJob,
  Invoice,
  LaserMachine,
  UserRole,
  getInvoiceConfirmedPct,
} from '../types';

interface Props {
  jobs: CypCutJob[];
  machines: LaserMachine[];
  invoices: Invoice[];
  role: UserRole;
  isOffline: boolean;
  onAdvanceJobStatus: (jobId: string, next: CypCutJob['productionStatus']) => void;
  onOverrideRelease: (jobId: string, reason: string) => void;
  onReassignJobMachine: (jobId: string, machineId: string) => void;
  onCreateMachine: (machine: {
    code: string;
    name: string;
    powerKw: string;
    bedSize: string;
  }) => void;
  onUpdateMachine: (
    machineId: string,
    patch: Partial<Pick<LaserMachine, 'code' | 'name' | 'powerKw' | 'bedSize' | 'isActive'>>
  ) => void;
  onToggleMachineUsb: (machineId: string, enabled: boolean, reason?: string) => void;
  onDeleteMachine: (machineId: string) => void;
  onGoToInvoicing: () => void;
}

export const CypCutQueue: React.FC<Props> = ({
  jobs,
  machines,
  invoices,
  role,
  isOffline,
  onAdvanceJobStatus,
  onOverrideRelease,
  onReassignJobMachine,
  onCreateMachine,
  onUpdateMachine,
  onToggleMachineUsb,
  onDeleteMachine,
  onGoToInvoicing,
}) => {
  const { t } = useI18n();
  const [overrideTarget, setOverrideTarget] = useState<CypCutJob | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [selectedMachineKey, setSelectedMachineKey] = useState<string>('ALL');
  const [showManageMachines, setShowManageMachines] = useState(false);
  const [usbTargetMachine, setUsbTargetMachine] = useState<LaserMachine | null>(null);
  const [usbActionReason, setUsbActionReason] = useState('');

  const [newMachine, setNewMachine] = useState({
    code: '',
    name: '',
    powerKw: '3 kW',
    bedSize: '3000 × 1500 mm',
  });

  const canOverride = role === 'SUPER_ADMIN';
  const canManageMachines = role === 'SUPER_ADMIN' || role === 'ADMIN';
  const canReassignMachine =
    role === 'SUPER_ADMIN' ||
    role === 'ADMIN' ||
    role === 'DESIGNER' ||
    role === 'MACHINE_OPERATOR';
  const showFinancials =
    role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'ACCOUNTANT';

  const activeMachines = useMemo(
    () => machines.filter((m) => m.isActive),
    [machines]
  );

  const getLinkedInvoice = (invoiceId: string) =>
    invoices.find((i) => i.id === invoiceId);

  const jobMatchesMachine = (job: CypCutJob, machine: LaserMachine) =>
    job.machineId === machine.id ||
    job.machineName.toLowerCase() === machine.name.toLowerCase();

  const filteredJobs = useMemo(() => {
    if (selectedMachineKey === 'ALL') return jobs;
    const machine = machines.find((m) => m.id === selectedMachineKey);
    if (!machine) return jobs;
    return jobs.filter((j) => jobMatchesMachine(j, machine));
  }, [jobs, machines, selectedMachineKey]);

  const selectedMachineObj = useMemo(
    () => machines.find((m) => m.id === selectedMachineKey) || null,
    [machines, selectedMachineKey]
  );

  const handleConfirmOverride = (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideTarget || overrideReason.trim().length < 6) return;
    onOverrideRelease(overrideTarget.id, overrideReason.trim());
    setOverrideTarget(null);
    setOverrideReason('');
  };

  const handleAddMachineSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMachine.code.trim() || !newMachine.name.trim()) return;
    onCreateMachine({
      code: newMachine.code.trim().toUpperCase(),
      name: newMachine.name.trim(),
      powerKw: newMachine.powerKw.trim() || '3 kW',
      bedSize: newMachine.bedSize.trim() || '3000 × 1500 mm',
    });
    setNewMachine({
      code: '',
      name: '',
      powerKw: '3 kW',
      bedSize: '3000 × 1500 mm',
    });
  };

  const pendingBridgeFiles = filteredJobs.filter(
    (j) =>
      j.releaseStatus !== 'PAYMENT_HOLD' &&
      (j.productionStatus === 'Sent to CypCut' || j.productionStatus === 'Queued')
  );
  const cuttingBridgeFiles = filteredJobs.filter((j) => j.productionStatus === 'Cutting');
  const heldBridgeFiles = filteredJobs.filter((j) => j.releaseStatus === 'PAYMENT_HOLD');

  // FULL PAGE: MANAGE CNC LASER MACHINES
  if (showManageMachines && canManageMachines) {
    return (
      <div className="space-y-5 sm:space-y-6">
        <div className="flex flex-wrap items-center gap-3 border-b border-[#E5ECF3] pb-4">
          <button
            type="button"
            onClick={() => setShowManageMachines(false)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-2 text-xs font-medium text-[#475D73] hover:border-[#79B3DB] sm:py-1.5"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Queue
          </button>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-[#112336] sm:text-xl">
              CNC Laser Machines
            </h1>
            <p className="text-xs text-[#64788E]">
              Configure your CypCut fiber laser machines. Set each PC&apos;s{' '}
              <code className="font-mono-tech rounded bg-[#F1F5F9] px-1 py-0.5 text-[11px] text-[#112336]">
                machineCode
              </code>{' '}
              in QaswaBridge <code className="font-mono-tech text-[11px]">config.json</code> for per-machine isolation.
            </p>
          </div>
        </div>

        {/* Add New CNC Laser Form */}
        <form
          onSubmit={handleAddMachineSubmit}
          className="rounded-xl border border-[#E5ECF3] bg-white p-4 sm:p-5"
        >
          <div className="mb-3 text-xs font-semibold text-[#112336]">
            Add CNC Laser Machine
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#546A80]">
                Machine Code *
              </label>
              <input
                required
                value={newMachine.code}
                onChange={(e) =>
                  setNewMachine({ ...newMachine, code: e.target.value.toUpperCase() })
                }
                placeholder="LASER-03"
                className="font-mono-tech w-full rounded-lg border border-[#DCE5EE] px-3 py-2 text-xs focus:border-[#4F94C4] focus:outline-none"
              />
            </div>
            <div className="lg:col-span-2">
              <label className="mb-1 block text-[11px] font-medium text-[#546A80]">
                Laser Machine Name *
              </label>
              <input
                required
                value={newMachine.name}
                onChange={(e) => setNewMachine({ ...newMachine, name: e.target.value })}
                placeholder="AORE Fiber Laser #3 (CypCut)"
                className="w-full rounded-lg border border-[#DCE5EE] px-3 py-2 text-xs focus:border-[#4F94C4] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#546A80]">
                Laser Power
              </label>
              <input
                value={newMachine.powerKw}
                onChange={(e) => setNewMachine({ ...newMachine, powerKw: e.target.value })}
                placeholder="6 kW"
                className="w-full rounded-lg border border-[#DCE5EE] px-3 py-2 text-xs focus:border-[#4F94C4] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#546A80]">
                Bed Size
              </label>
              <input
                value={newMachine.bedSize}
                onChange={(e) => setNewMachine({ ...newMachine, bedSize: e.target.value })}
                placeholder="3000 × 1500 mm"
                className="w-full rounded-lg border border-[#DCE5EE] px-3 py-2 text-xs focus:border-[#4F94C4] focus:outline-none"
              />
            </div>
          </div>
          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E6FA3] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E4E79]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Laser Machine
            </button>
          </div>
        </form>

        {/* Registered Laser Machines List */}
        <div className="overflow-x-auto rounded-xl border border-[#E5ECF3] bg-white">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#EEF3F8] text-[#64788E]">
                <th className="px-5 py-3 font-medium">Code</th>
                <th className="px-5 py-3 font-medium">CNC Laser Name</th>
                <th className="px-5 py-3 font-medium">Specs</th>
                <th className="px-5 py-3 font-medium">USB Mass Storage</th>
                <th className="px-5 py-3 font-medium">Active Jobs</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {machines.map((m) => {
                const activeCount = jobs.filter(
                  (j) => jobMatchesMachine(j, m) && j.productionStatus !== 'Completed'
                ).length;
                return (
                  <tr key={m.id} className="hover:bg-[#FAFBFD]">
                    <td className="px-5 py-3.5 font-mono-tech font-semibold text-[#2E6FA3]">
                      {m.code}
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-[#112336]">{m.name}</td>
                    <td className="px-5 py-3.5 text-[#546A80]">
                      {m.powerKw} · {m.bedSize}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            m.usbStorageEnabled
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {m.usbStorageEnabled ? (
                            <>
                              <Unlock className="h-3 w-3" />
                              USB Enabled
                            </>
                          ) : (
                            <>
                              <Lock className="h-3 w-3" />
                              USB Locked
                            </>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setShowManageMachines(false);
                            setUsbTargetMachine(m);
                            setUsbActionReason('');
                          }}
                          className="rounded-md border border-[#DCE5EE] bg-white px-2 py-0.5 text-[11px] font-medium text-[#2E6FA3] hover:border-[#79B3DB]"
                        >
                          {m.usbStorageEnabled ? 'Lock USB' : 'Enable USB'}
                        </button>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 font-mono-tech text-[#112336]">
                      {activeCount}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          m.isActive
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            m.isActive ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                        {m.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateMachine(m.id, { isActive: !m.isActive })
                          }
                          className="rounded-lg border border-[#DCE5EE] bg-white px-2.5 py-1 text-[11px] font-medium text-[#546A80] hover:border-[#79B3DB] hover:text-[#2E6FA3]"
                        >
                          {m.isActive ? 'Disable' : 'Enable'}
                        </button>
                        {activeCount === 0 && machines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeleteMachine(m.id)}
                            title="Remove laser machine"
                            className="rounded-lg border border-red-200 bg-red-50 p-1.5 text-red-600 hover:bg-red-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // FULL PAGE: ADMIN MACHINE USB PORT ENABLE / DISABLE
  if (usbTargetMachine && canManageMachines) {
    const willEnable = !usbTargetMachine.usbStorageEnabled;
    const handleConfirmUsbToggle = (e: React.FormEvent) => {
      e.preventDefault();
      onToggleMachineUsb(usbTargetMachine.id, willEnable, usbActionReason.trim());
      setUsbTargetMachine(null);
      setUsbActionReason('');
    };

    return (
      <div className="space-y-5 sm:space-y-6">
        <div className="flex flex-wrap items-center gap-3 border-b border-[#E5ECF3] pb-4">
          <button
            type="button"
            onClick={() => {
              setUsbTargetMachine(null);
              setUsbActionReason('');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-2 text-xs font-medium text-[#475D73] hover:border-[#79B3DB] sm:py-1.5"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Queue
          </button>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-[#112336] sm:text-xl">
              {willEnable ? 'Enable' : 'Disable (Lock)'} Machine USB Ports · {usbTargetMachine.code}
            </h1>
            <p className="text-xs text-[#64788E]">
              Admin-only hardware control via QaswaBridge (Windows USBSTOR). Permanently logged in the SHA-256 Audit Trail.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleConfirmUsbToggle}
          className="max-w-2xl rounded-xl border border-[#E5ECF3] bg-white p-4 sm:p-6"
        >
          <div className="grid gap-3 rounded-lg border border-[#EEF3F8] bg-[#FAFBFD] p-3.5 text-xs sm:grid-cols-2 sm:gap-4 sm:p-4">
            <div>
              <div className="text-[#8396A8]">Laser Machine</div>
              <div className="mt-0.5 font-semibold text-[#112336]">
                {usbTargetMachine.name} ({usbTargetMachine.code})
              </div>
            </div>
            <div>
              <div className="text-[#8396A8]">Current USB Storage Policy</div>
              <div className="mt-0.5 font-semibold text-[#112336]">
                {usbTargetMachine.usbStorageEnabled
                  ? 'Enabled (USB flash drives allowed)'
                  : 'Locked (USB flash drives blocked)'}
              </div>
            </div>
            <div className="sm:col-span-2">
              <div className="text-[#8396A8]">Hardware Safety Guarantee</div>
              <div className="mt-0.5 text-[#475D73]">
                Controls Windows <code className="font-mono-tech rounded bg-[#EEF3F8] px-1">USBSTOR</code> mass storage driver only. Keyboard, mouse, and your Friendess CypCutE USB license dongle remain 100% active.
              </div>
            </div>
          </div>

          <div className="mt-5">
            <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
              Audit Reason {willEnable ? '*' : '(Optional)'}
            </label>
            <textarea
              required={willEnable}
              minLength={willEnable ? 4 : 0}
              rows={3}
              value={usbActionReason}
              onChange={(e) => setUsbActionReason(e.target.value)}
              placeholder={
                willEnable
                  ? 'e.g., Temporary USB access for CypCutE parameter backup by engineer...'
                  : 'e.g., Maintenance finished — re-locking USB flash drives on laser PC'
              }
              className="w-full rounded-lg border border-[#DCE5EE] p-3 text-sm focus:border-[#4F94C4] focus:outline-none"
            />
          </div>

          <div className="mt-6 flex flex-col-reverse gap-2 border-t border-[#EEF3F8] pt-4 sm:flex-row sm:justify-end sm:gap-2.5">
            <button
              type="button"
              onClick={() => {
                setUsbTargetMachine(null);
                setUsbActionReason('');
              }}
              className="rounded-lg border border-[#DCE5EE] px-4 py-2.5 text-xs font-medium text-[#546A80] sm:py-2"
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-5 py-2.5 text-xs font-semibold text-white sm:py-2 ${
                willEnable
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-[#2E6FA3] hover:bg-[#1E4E79]'
              }`}
            >
              {willEnable ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
              {willEnable ? 'Unlock USB Flash Drives' : 'Lock (Disable) USB Flash Drives'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // FULL PAGE: ADMIN OVERRIDE RELEASE
  if (overrideTarget) {
    const linkedInv = getLinkedInvoice(overrideTarget.invoiceId);
    const pct = linkedInv ? getInvoiceConfirmedPct(linkedInv) : 0;

    return (
      <div className="space-y-5 sm:space-y-6">
        <div className="flex flex-wrap items-center gap-3 border-b border-[#E5ECF3] pb-4">
          <button
            type="button"
            onClick={() => {
              setOverrideTarget(null);
              setOverrideReason('');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-2 text-xs font-medium text-[#475D73] hover:border-[#79B3DB] sm:py-1.5"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-[#112336] sm:text-xl">
              Admin Override Release · {overrideTarget.jobCode}
            </h1>
            <p className="text-xs text-[#64788E]">
              Releasing below 50% confirmed deposit is permanently recorded in the Audit Log.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleConfirmOverride}
          className="max-w-2xl rounded-xl border border-[#E5ECF3] bg-white p-4 sm:p-6"
        >
          <div className="grid gap-3 rounded-lg border border-[#EEF3F8] bg-[#FAFBFD] p-3.5 text-xs sm:grid-cols-2 sm:gap-4 sm:p-4">
            <div>
              <div className="text-[#8396A8]">Client</div>
              <div className="mt-0.5 font-semibold text-[#112336]">
                {overrideTarget.clientCompany}
              </div>
            </div>
            <div>
              <div className="text-[#8396A8]">CNC Laser Machine</div>
              <div className="mt-0.5 font-semibold text-[#112336]">
                {overrideTarget.machineName}
              </div>
            </div>
            <div>
              <div className="text-[#8396A8]">Cutting File</div>
              <div className="font-mono-tech mt-0.5 break-all font-medium text-[#2E6FA3]">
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

          <div className="mt-6 flex flex-col-reverse gap-2 border-t border-[#EEF3F8] pt-4 sm:flex-row sm:justify-end sm:gap-2.5">
            <button
              type="button"
              onClick={() => {
                setOverrideTarget(null);
                setOverrideReason('');
              }}
              className="rounded-lg border border-[#DCE5EE] px-4 py-2.5 text-xs font-medium text-[#546A80] sm:py-2"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#2E6FA3] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1E4E79] sm:py-2"
            >
              Log Override &amp; Release to CypCut
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-[#112336] sm:text-xl">
            {t('cc.title')}
          </h1>
          <p className="mt-0.5 text-xs text-[#64788E]">{t('cc.sub')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManageMachines && (
            <button
              type="button"
              onClick={() => setShowManageMachines(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-1.5 text-xs font-medium text-[#475D73] hover:border-[#79B3DB] hover:text-[#2E6FA3]"
            >
              <Settings2 className="h-3.5 w-3.5" />
              Manage Lasers ({activeMachines.length})
            </button>
          )}
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E5ECF3] bg-white px-2.5 py-1 text-xs text-[#546A80]">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="font-mono-tech text-[11px]">
              {isOffline ? 'Bridge: LAN' : 'Bridge: Connected'}
            </span>
          </div>
        </div>
      </div>

      {/* Multi-Machine CNC Laser Filter Tabs */}
      {machines.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedMachineKey('ALL')}
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition ${
              selectedMachineKey === 'ALL'
                ? 'border-[#2E6FA3] bg-[#2E6FA3] text-white'
                : 'border-[#E5ECF3] bg-white text-[#475D73] hover:border-[#79B3DB]'
            }`}
          >
            <Cpu className="h-3.5 w-3.5" />
            <span>All CNC Lasers</span>
            <span
              className={`font-mono-tech rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                selectedMachineKey === 'ALL'
                  ? 'bg-white/20 text-white'
                  : 'bg-[#EEF3F8] text-[#475D73]'
              }`}
            >
              {jobs.filter((j) => j.productionStatus !== 'Completed').length}
            </span>
          </button>

          {machines.map((m) => {
            const machineJobs = jobs.filter((j) => jobMatchesMachine(j, m));
            const activeCount = machineJobs.filter(
              (j) => j.productionStatus !== 'Completed'
            ).length;
            const isCuttingNow = machineJobs.some(
              (j) => j.productionStatus === 'Cutting'
            );
            const isSelected = selectedMachineKey === m.id;

            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMachineKey(m.id)}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                  isSelected
                    ? 'border-[#2E6FA3] bg-[#2E6FA3] text-white'
                    : m.isActive
                    ? 'border-[#E5ECF3] bg-white text-[#112336] hover:border-[#79B3DB]'
                    : 'border-[#EEF3F8] bg-[#FAFBFD] text-[#94A4B5]'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    isCuttingNow
                      ? 'animate-pulse bg-emerald-400'
                      : m.isActive
                      ? isSelected
                        ? 'bg-sky-200'
                        : 'bg-[#4F94C4]'
                      : 'bg-slate-300'
                  }`}
                />
                <span>{m.name}</span>
                <span
                  className={`font-mono-tech text-[10px] ${
                    isSelected ? 'text-sky-100' : 'text-[#8396A8]'
                  }`}
                >
                  {m.powerKw}
                </span>
                <span
                  className={`font-mono-tech rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                    isSelected
                      ? 'bg-white/20 text-white'
                      : 'bg-[#EEF3F8] text-[#475D73]'
                  }`}
                >
                  {activeCount}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Machine USB Mass Storage Security Control (Admin Privileges Only) */}
      {machines.length > 0 && (
        <div className="rounded-xl border border-[#E5ECF3] bg-white p-3.5 sm:p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#112336]">
              <Usb className="h-4 w-4 text-[#2E6FA3]" />
              <span>Machine USB Port Control</span>
              <span className="rounded-full bg-[#EEF3F8] px-2 py-0.5 text-[10px] font-medium text-[#546A80]">
                Admin Only · USBSTOR
              </span>
            </div>
            <span className="text-[11px] text-[#8396A8]">
              Blocks USB flash drives only — keyboard, mouse &amp; CypCutE dongle stay active
            </span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {(selectedMachineObj ? [selectedMachineObj] : machines).map((m) => {
              const isEnabled = Boolean(m.usbStorageEnabled);
              const enforced = m.usbEnforcedState || 'UNKNOWN';
              const isSynced =
                (isEnabled && enforced === 'UNLOCKED') ||
                (!isEnabled && enforced === 'LOCKED');
              const needsAdmin = enforced === 'NEEDS_ADMIN';

              return (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#EEF3F8] bg-[#FAFBFD] px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tech font-semibold text-[#112336]">
                        {m.code}
                      </span>
                      <span className="truncate text-[#546A80]">{m.name}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                      {isEnabled ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-700">
                          <Unlock className="h-3 w-3" />
                          USB Enabled
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                          <ShieldCheck className="h-3 w-3" />
                          USB Locked
                        </span>
                      )}

                      {needsAdmin ? (
                        <span
                          title={m.usbLastError || 'Run QaswaBridge as Windows Administrator'}
                          className="inline-flex items-center gap-1 text-red-600"
                        >
                          <ShieldAlert className="h-3 w-3" />
                          Run Bridge as Win Admin
                        </span>
                      ) : isSynced ? (
                        <span className="font-mono-tech text-[#546A80]">
                          PC Verified{m.usbLastAckAt ? ` · ${m.usbLastAckAt.slice(11, 16)}` : ''}
                        </span>
                      ) : (
                        <span className="text-[#8396A8]">Awaiting Laser PC sync</span>
                      )}
                    </div>
                    {m.usbUpdatedBy && (
                      <div className="mt-1 truncate text-[10px] text-[#8396A8]">
                        {m.usbUpdatedBy}
                        {m.usbReason ? ` · ${m.usbReason}` : ''}
                      </div>
                    )}
                  </div>

                  {canManageMachines ? (
                    <button
                      type="button"
                      onClick={() => {
                        setUsbTargetMachine(m);
                        setUsbActionReason('');
                      }}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        isEnabled
                          ? 'bg-[#2E6FA3] text-white hover:bg-[#1E4E79]'
                          : 'border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                      }`}
                    >
                      {isEnabled ? (
                        <>
                          <Lock className="h-3 w-3" />
                          Disable USB
                        </>
                      ) : (
                        <>
                          <Unlock className="h-3 w-3" />
                          Enable USB
                        </>
                      )}
                    </button>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#EEF3F8] px-2.5 py-1 text-[11px] font-medium text-[#64788E]">
                      <Lock className="h-3 w-3" />
                      Admin Controlled
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Mobile Job Cards */}
      <div className="space-y-3 md:hidden">
        {filteredJobs.length === 0 ? (
          <div className="rounded-xl border border-[#E5ECF3] bg-white p-6 text-center text-xs text-[#64788E]">
            No jobs assigned to {selectedMachineObj ? selectedMachineObj.name : 'the laser queue'}.
          </div>
        ) : (
          filteredJobs.map((job) => {
            const inv = getLinkedInvoice(job.invoiceId);
            const pct = inv ? getInvoiceConfirmedPct(inv) : 0;
            const isHeld = job.releaseStatus === 'PAYMENT_HOLD';
            const hasPendingPayment = inv?.payments.some(
              (p) => p.confirmationStatus === 'PENDING'
            );
            const matchedMachine = machines.find((m) => jobMatchesMachine(job, m));

            return (
              <div
                key={job.id}
                className="rounded-xl border border-[#E5ECF3] bg-white p-4 text-xs shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono-tech text-sm font-semibold text-[#2E6FA3]">
                      {job.jobCode}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#8396A8]">
                      {job.thicknessMm} mm · Qty {job.quantity}
                    </div>
                  </div>
                  {isHeld ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700">
                      <Lock className="h-3 w-3" />
                      {t('cc.paymentHold')}
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" />
                      {job.productionStatus}
                    </span>
                  )}
                </div>

                {/* Assigned Laser Machine */}
                <div className="mt-2.5">
                  {canReassignMachine &&
                  job.productionStatus !== 'Completed' &&
                  activeMachines.length > 1 ? (
                    <select
                      aria-label={`Laser machine for ${job.jobCode}`}
                      value={matchedMachine?.id || ''}
                      onChange={(e) => {
                        if (e.target.value) onReassignJobMachine(job.id, e.target.value);
                      }}
                      className="w-full rounded-lg border border-[#DCE5EE] bg-[#FAFBFD] px-2.5 py-1.5 text-[11px] font-medium text-[#112336] focus:border-[#4F94C4] focus:outline-none"
                    >
                      {!matchedMachine && (
                        <option value="">{job.machineName}</option>
                      )}
                      {activeMachines.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.code} · {m.name} ({m.powerKw})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-medium text-[#475D73]">
                      <Cpu className="h-3 w-3 text-[#2E6FA3]" />
                      {job.machineName}
                    </span>
                  )}
                </div>

                <div className="mt-3">
                  <div className="font-semibold text-[#112336]">{job.clientCompany}</div>
                  <div className="font-mono-tech mt-0.5 break-all text-[11px] text-[#64788E]">
                    {job.filename}
                  </div>
                  {job.overrideReason && (
                    <div className="mt-1 text-[11px] text-[#2E6FA3]">
                      Override: {job.overrideReason}
                    </div>
                  )}
                </div>

                <div className="mt-3 flex items-center gap-2.5">
                  <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-[#EEF3F8]">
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

                <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-[#F1F5F9] pt-3">
                  {isHeld ? (
                    <>
                      {showFinancials && (
                        <button
                          onClick={onGoToInvoicing}
                          className="flex-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-center font-semibold text-amber-800 active:bg-amber-100"
                        >
                          {hasPendingPayment ? 'Confirm Deposit' : 'Record 50%'}
                        </button>
                      )}
                      {canOverride && (
                        <button
                          onClick={() => setOverrideTarget(job)}
                          className="rounded-lg border border-[#DCE5EE] bg-white px-3.5 py-2 font-medium text-[#546A80] active:bg-[#F5F8FB]"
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
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#2E6FA3] px-3 py-2.5 font-semibold text-white active:bg-[#1E4E79]"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {t('cc.open')}
                    </button>
                  ) : job.productionStatus === 'Cutting' ? (
                    <button
                      onClick={() => onAdvanceJobStatus(job.id, 'Completed')}
                      className="w-full rounded-lg bg-emerald-600 px-3 py-2.5 font-semibold text-white active:bg-emerald-700"
                    >
                      {t('cc.complete')}
                    </button>
                  ) : (
                    <span className="text-[#8396A8]">Done</span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Job Table */}
      <div className="hidden overflow-x-auto rounded-xl border border-[#E5ECF3] bg-white md:block">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#EEF3F8] text-[#64788E]">
              <th className="px-5 py-3 font-medium">Job</th>
              <th className="px-5 py-3 font-medium">CNC Laser</th>
              <th className="px-5 py-3 font-medium">Client &amp; File</th>
              <th className="px-5 py-3 font-medium">Deposit</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {filteredJobs.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-xs text-[#64788E]">
                  No jobs assigned to {selectedMachineObj ? selectedMachineObj.name : 'the laser queue'}.
                </td>
              </tr>
            ) : (
              filteredJobs.map((job) => {
                const inv = getLinkedInvoice(job.invoiceId);
                const pct = inv ? getInvoiceConfirmedPct(inv) : 0;
                const isHeld = job.releaseStatus === 'PAYMENT_HOLD';
                const hasPendingPayment = inv?.payments.some(
                  (p) => p.confirmationStatus === 'PENDING'
                );
                const matchedMachine = machines.find((m) => jobMatchesMachine(job, m));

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
                      {canReassignMachine &&
                      job.productionStatus !== 'Completed' &&
                      activeMachines.length > 1 ? (
                        <select
                          aria-label={`Laser machine for ${job.jobCode}`}
                          value={matchedMachine?.id || ''}
                          onChange={(e) => {
                            if (e.target.value) onReassignJobMachine(job.id, e.target.value);
                          }}
                          className="max-w-[210px] rounded-lg border border-[#DCE5EE] bg-[#FAFBFD] px-2.5 py-1.5 text-[11px] font-medium text-[#112336] hover:border-[#79B3DB] focus:border-[#4F94C4] focus:outline-none"
                        >
                          {!matchedMachine && (
                            <option value="">{job.machineName}</option>
                          )}
                          {activeMachines.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.code} · {m.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-[#F1F5F9] px-2.5 py-1 text-[11px] font-medium text-[#475D73]">
                          <Cpu className="h-3 w-3 text-[#2E6FA3]" />
                          {job.machineName}
                        </span>
                      )}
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
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Compact Bridge Storage Summary */}
      <div className="rounded-xl border border-[#E5ECF3] bg-white p-4 sm:p-5">
        <div className="mb-3 flex flex-col gap-1 text-xs sm:flex-row sm:items-center sm:justify-between">
          <span className="font-semibold text-[#112336]">
            {t('cc.folders')}
            {selectedMachineObj ? ` · ${selectedMachineObj.name}` : ''}
          </span>
          <span className="text-[11px] text-[#8396A8] sm:text-xs">
            Stored on Main Server · Per-Laser Bridge Isolation (auto-deleted on complete/hold/reassign)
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
                      className="flex items-center justify-between gap-2 font-mono-tech text-[11px] font-medium text-[#112336]"
                    >
                      <span className="truncate">{f.filename}</span>
                      {selectedMachineKey === 'ALL' && (
                        <span className="shrink-0 rounded bg-[#EEF3F8] px-1.5 py-0.5 text-[10px] text-[#546A80]">
                          {machines.find((m) => jobMatchesMachine(f, m))?.code || 'LASER'}
                        </span>
                      )}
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
