import React, { useState } from 'react';
import { ArrowLeft, Download, Pencil, Pin, Plus, Search, Trash2, Upload } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { DocumentItem, Invoice, LaserMachine, StaffMember, UserRole } from '../types';

interface DocsProps {
  documents: DocumentItem[];
  invoices: Invoice[];
  machines: LaserMachine[];
  role: UserRole;
  isOffline: boolean;
  onTogglePin: (docId: string) => void;
  onUploadDoc: (
    doc: Omit<DocumentItem, 'id' | 'checksum' | 'uploadedBy' | 'uploadedAt'> & {
      machineId?: string;
    },
    file?: File | null
  ) => void;
  onDownloadDoc: (doc: DocumentItem) => void;
  onQueueForCypCut: (doc: DocumentItem, invoiceId?: string, machineId?: string) => void;
}

export const DocumentsView: React.FC<DocsProps> = ({
  documents,
  invoices,
  machines,
  role,
  isOffline,
  onTogglePin,
  onUploadDoc,
  onDownloadDoc,
  onQueueForCypCut,
}) => {
  const { t } = useI18n();
  const activeMachines = machines.filter((m) => m.isActive);
  const defaultMachineId = activeMachines[0]?.id || machines[0]?.id || '';
  const [category, setCategory] = useState<string>('All');
  const [query, setQuery] = useState('');
  const [showUpload, setShowUpload] = useState(false);
  const [queueTargetDoc, setQueueTargetDoc] = useState<DocumentItem | null>(null);
  const [queueInvoiceId, setQueueInvoiceId] = useState('');
  const [queueMachineId, setQueueMachineId] = useState(defaultMachineId);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [form, setForm] = useState({
    title: '',
    filename: '',
    extension: 'dxf' as DocumentItem['extension'],
    category: 'Shop Drawings' as DocumentItem['category'],
    status: 'Approved' as DocumentItem['status'],
    linkedInvoiceId: '',
    machineId: defaultMachineId,
    pinnedOffline: true,
  });

  const visibleDocs = documents.filter((d) => {
    if (
      (role === 'MACHINE_OPERATOR' || role === 'DESIGNER') &&
      d.category !== 'Shop Drawings' &&
      d.category !== 'Client POs'
    ) {
      return false;
    }
    if (role === 'MACHINE_OPERATOR' && d.category !== 'Shop Drawings') return false;
    if (category !== 'All' && d.category !== category) return false;
    if (
      query &&
      !d.title.toLowerCase().includes(query.toLowerCase()) &&
      !d.filename.toLowerCase().includes(query.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const handleUpload = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title) return;
    const inv = invoices.find((i) => i.id === form.linkedInvoiceId);
    onUploadDoc(
      {
        title: form.title,
        filename:
          selectedFile?.name ||
          form.filename ||
          `${form.title.replace(/\s+/g, '_')}.${form.extension}`,
        extension: form.extension,
        category: form.category,
        status: form.status,
        linkedClient: inv?.clientCompany,
        linkedInvoiceId: inv?.id,
        machineId: form.machineId || defaultMachineId || undefined,
        sizeKb: selectedFile
          ? Math.max(1, Math.round(selectedFile.size / 1024))
          : Math.floor(320 + Math.random() * 1400),
        pinnedOffline: form.pinnedOffline,
        pendingSync: isOffline,
      },
      selectedFile
    );
    setShowUpload(false);
    setSelectedFile(null);
    setForm({
      title: '',
      filename: '',
      extension: 'dxf',
      category: 'Shop Drawings',
      status: 'Approved',
      linkedInvoiceId: '',
      machineId: defaultMachineId,
      pinnedOffline: true,
    });
  };

  // FULL PAGE: LINK UNLINKED CAD FILE TO INVOICE BEFORE SENDING TO CYPCUT
  if (queueTargetDoc) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-3 border-b border-[#E5ECF3] pb-4">
          <button
            type="button"
            onClick={() => {
              setQueueTargetDoc(null);
              setQueueInvoiceId('');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-1.5 text-xs font-medium text-[#475D73] hover:border-[#79B3DB]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#112336]">
              Queue CAD File to CNC Laser
            </h1>
            <p className="text-xs text-[#64788E]">
              Choose the order and target CNC laser machine for{' '}
              <span className="font-mono-tech font-medium text-[#112336]">{queueTargetDoc.filename}</span>.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!queueInvoiceId) return;
            onQueueForCypCut(queueTargetDoc, queueInvoiceId, queueMachineId || defaultMachineId);
            setQueueTargetDoc(null);
            setQueueInvoiceId('');
          }}
          className="max-w-xl space-y-4 rounded-xl border border-[#E5ECF3] bg-white p-4 sm:p-6"
        >
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
              Invoice / Quotation *
            </label>
            <select
              required
              value={queueInvoiceId}
              onChange={(e) => setQueueInvoiceId(e.target.value)}
              className="w-full rounded-lg border border-[#DCE5EE] bg-white px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
            >
              <option value="">-- Select Invoice / Quotation --</option>
              {invoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoiceNumber} — {inv.clientCompany}
                </option>
              ))}
            </select>
            {invoices.length === 0 && (
              <p className="mt-1.5 text-xs text-amber-700">
                No quotations or invoices found. Ask Admin/Accountant to create one first (or restart the backend if newly updated).
              </p>
            )}
          </div>

          {activeMachines.length > 0 && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
                Target CNC Laser Machine *
              </label>
              <select
                required
                value={queueMachineId || defaultMachineId}
                onChange={(e) => setQueueMachineId(e.target.value)}
                className="w-full rounded-lg border border-[#DCE5EE] bg-white px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
              >
                {activeMachines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.code} — {m.name} ({m.powerKw})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="mt-6 flex flex-col-reverse gap-2 border-t border-[#EEF3F8] pt-4 sm:flex-row sm:justify-end sm:gap-2.5">
            <button
              type="button"
              onClick={() => {
                setQueueTargetDoc(null);
                setQueueInvoiceId('');
              }}
              className="min-h-[42px] rounded-lg border border-[#DCE5EE] px-4 py-2 text-xs font-medium text-[#546A80] sm:min-h-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!queueInvoiceId}
              className="min-h-[42px] rounded-lg bg-[#2E6FA3] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1E4E79] disabled:opacity-50 sm:min-h-0"
            >
              Queue for CypCut
            </button>
          </div>
        </form>
      </div>
    );
  }

  // FULL PAGE: UPLOAD DOCUMENT
  if (showUpload) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-3 border-b border-[#E5ECF3] pb-4">
          <button
            type="button"
            onClick={() => setShowUpload(false)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-1.5 text-xs font-medium text-[#475D73] hover:border-[#79B3DB]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#112336]">
              Upload Document
            </h1>
            <p className="text-xs text-[#64788E]">
              {isOffline
                ? 'Offline Mode — file will queue locally and upload once online.'
                : 'Add CAD drawings, client POs, or HR records to the vault.'}
            </p>
          </div>
        </div>

        <form
          onSubmit={handleUpload}
          className="max-w-3xl rounded-xl border border-[#E5ECF3] bg-white p-4 sm:p-6"
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
                Document Title *
              </label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Facade CNC Elevation Panel — Rev 2"
                className="w-full rounded-lg border border-[#DCE5EE] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#546A80]">Category</label>
              <select
                value={form.category}
                onChange={(e) =>
                  setForm({ ...form, category: e.target.value as DocumentItem['category'] })
                }
                className="w-full rounded-lg border border-[#DCE5EE] bg-white px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
              >
                <option>Shop Drawings</option>
                <option>Client POs</option>
                {role !== 'DESIGNER' && <option>HR Records</option>}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#546A80]">File Format</label>
              <select
                value={form.extension}
                onChange={(e) =>
                  setForm({ ...form, extension: e.target.value as DocumentItem['extension'] })
                }
                className="font-mono-tech w-full rounded-lg border border-[#DCE5EE] bg-white px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
              >
                <option value="dxf">.dxf (AutoCAD)</option>
                <option value="lxds">.lxds (CypNest)</option>
                <option value="nc">.nc (CNC Code)</option>
                <option value="pdf">.pdf (Document)</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
                Select File (Optional)
              </label>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-[#79B3DB] bg-[#FAFBFD] px-3.5 py-2.5 text-xs font-medium text-[#2E6FA3] hover:bg-[#F2F8FC]">
                <Upload className="h-4 w-4 shrink-0" />
                <span className="truncate">{form.filename || 'Choose file from computer...'}</span>
                <input
                  type="file"
                  className="hidden"
                  accept=".dxf,.lxds,.nc,.dwg,.pdf"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    setSelectedFile(file);
                    const extMatch = file?.name.split('.').pop()?.toLowerCase();
                    const validExt =
                      extMatch === 'dxf' ||
                      extMatch === 'lxds' ||
                      extMatch === 'nc' ||
                      extMatch === 'pdf' ||
                      extMatch === 'dwg'
                        ? (extMatch as DocumentItem['extension'])
                        : form.extension;
                    setForm({ ...form, filename: file?.name || '', extension: validExt });
                  }}
                />
              </label>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
                Link to Invoice / Quotation
              </label>
              <select
                value={form.linkedInvoiceId}
                onChange={(e) => setForm({ ...form, linkedInvoiceId: e.target.value })}
                className="w-full rounded-lg border border-[#DCE5EE] bg-white px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
              >
                <option value="">
                  {invoices.length === 0
                    ? 'No quotations/invoices available'
                    : '-- Select Invoice / Quotation --'}
                </option>
                {invoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoiceNumber} — {inv.clientCompany}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-[#64788E]">
                CAD Shop Drawings (.dxf, .lxds, .nc) automatically appear in the CypCut Queue (released once ≥50% deposit is confirmed).
              </p>
            </div>

            {form.category === 'Shop Drawings' &&
              ['dxf', 'lxds', 'nc'].includes(form.extension) &&
              activeMachines.length > 0 && (
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
                    Target CNC Laser Machine
                  </label>
                  <select
                    value={form.machineId || defaultMachineId}
                    onChange={(e) => setForm({ ...form, machineId: e.target.value })}
                    className="w-full rounded-lg border border-[#DCE5EE] bg-white px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
                  >
                    {activeMachines.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.code} — {m.name} ({m.powerKw} · {m.bedSize})
                      </option>
                    ))}
                  </select>
                </div>
              )}

            <div className="sm:col-span-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#112336]">
                <input
                  type="checkbox"
                  checked={form.pinnedOffline}
                  onChange={(e) => setForm({ ...form, pinnedOffline: e.target.checked })}
                  className="h-4 w-4 accent-[#2E6FA3]"
                />
                Pin file for offline access on this device
              </label>
            </div>
          </div>

          <div className="mt-6 flex flex-col-reverse gap-2 border-t border-[#EEF3F8] pt-4 sm:flex-row sm:justify-end sm:gap-2.5">
            <button
              type="button"
              onClick={() => setShowUpload(false)}
              className="min-h-[42px] rounded-lg border border-[#DCE5EE] px-4 py-2 text-xs font-medium text-[#546A80] sm:min-h-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[42px] rounded-lg bg-[#2E6FA3] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1E4E79] sm:min-h-0"
            >
              {isOffline ? 'Queue Offline Upload' : 'Upload to Vault'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-[#112336] sm:text-xl">
            {t('doc.title')}
          </h1>
          <p className="mt-0.5 text-xs text-[#64788E]">{t('doc.sub')}</p>
        </div>
        {role !== 'MACHINE_OPERATOR' && (
          <button
            onClick={() => setShowUpload(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E6FA3] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#1E4E79]"
          >
            <Upload className="h-3.5 w-3.5" />
            {isOffline ? 'Queue Upload' : t('doc.upload')}
          </button>
        )}
      </div>

      {/* Minimal Filter Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="no-scrollbar flex gap-1 overflow-x-auto pb-0.5">
          {['All', 'Shop Drawings', 'Client POs', 'HR Records'].map((cat) => (
            <button
              key={cat}
              onClick={() => setCategory(cat)}
              className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                category === cat
                  ? 'bg-[#EBF4FB] font-semibold text-[#1E4E79]'
                  : 'text-[#64788E] hover:text-[#112336]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-56">
          <Search className="absolute top-2.5 left-3 h-3.5 w-3.5 text-[#94A4B5]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search files..."
            className="w-full rounded-lg border border-[#E5ECF3] bg-white py-2 pr-3 pl-8 text-xs focus:border-[#79B3DB] focus:outline-none sm:py-1.5"
          />
        </div>
      </div>

      {/* Mobile Document Cards */}
      <div className="space-y-3 md:hidden">
        {visibleDocs.map((doc) => {
          const isCad =
            doc.extension === 'dxf' || doc.extension === 'lxds' || doc.extension === 'nc';
          const linkedInv = doc.linkedInvoiceId
            ? invoices.find((i) => i.id === doc.linkedInvoiceId)
            : undefined;
          const refLabel = linkedInv
            ? `${linkedInv.invoiceNumber} · ${linkedInv.clientCompany}`
            : doc.linkedClient || doc.linkedStaff || 'Unlinked';

          return (
            <div
              key={doc.id}
              className="rounded-xl border border-[#E5ECF3] bg-white p-4 text-xs shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-[#112336]">{doc.title}</div>
                  <div className="font-mono-tech mt-0.5 break-all text-[11px] text-[#64788E]">
                    {doc.filename} · {doc.sizeKb} KB
                  </div>
                </div>
                <button
                  onClick={() => onTogglePin(doc.id)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                    doc.pinnedOffline
                      ? 'bg-[#EBF4FB] text-[#2E6FA3]'
                      : 'bg-[#F5F8FB] text-[#8396A8]'
                  }`}
                >
                  <Pin className="h-3 w-3" />
                  {doc.pinnedOffline ? 'Pinned' : 'Pin'}
                </button>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#546A80]">
                <span className="rounded bg-[#F5F8FB] px-2 py-0.5 font-medium">
                  {doc.category}
                </span>
                <span className="truncate">{refLabel}</span>
              </div>

              {role !== 'MACHINE_OPERATOR' && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#F1F5F9] pt-3">
                  <button
                    onClick={() => onDownloadDoc(doc)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-2 font-medium text-[#546A80]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {t('doc.download')}
                  </button>
                  {isCad &&
                  doc.status === 'Approved' &&
                  (role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'DESIGNER') ? (
                    <button
                      onClick={() => {
                        const hasLinked =
                          doc.linkedInvoiceId && invoices.some((i) => i.id === doc.linkedInvoiceId);
                        if (hasLinked && activeMachines.length <= 1) {
                          onQueueForCypCut(doc, doc.linkedInvoiceId, defaultMachineId);
                        } else {
                          setQueueTargetDoc(doc);
                          setQueueInvoiceId(hasLinked ? doc.linkedInvoiceId || '' : '');
                          setQueueMachineId(defaultMachineId);
                        }
                      }}
                      className="flex-1 rounded-lg border border-[#79B3DB] bg-[#EBF4FB] px-3 py-2 text-center font-semibold text-[#1E4E79]"
                    >
                      {t('doc.sendCypcut')}
                    </button>
                  ) : null}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Desktop Document Table */}
      <div className="hidden overflow-x-auto rounded-xl border border-[#E5ECF3] bg-white md:block">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#EEF3F8] text-[#64788E]">
              <th className="px-5 py-3 font-medium">File</th>
              <th className="px-5 py-3 font-medium">Category</th>
              <th className="px-5 py-3 font-medium">Reference</th>
              <th className="px-5 py-3 font-medium">Offline</th>
              <th className="px-5 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {visibleDocs.map((doc) => {
              const isCad =
                doc.extension === 'dxf' || doc.extension === 'lxds' || doc.extension === 'nc';
              return (
                <tr key={doc.id} className="hover:bg-[#FAFBFD]">
                  <td className="px-5 py-3.5">
                    <div className="font-semibold text-[#112336]">{doc.title}</div>
                    <div className="font-mono-tech mt-0.5 text-[11px] text-[#64788E]">
                      {doc.filename} · {doc.sizeKb} KB
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-[#546A80]">{doc.category}</td>
                  <td className="px-5 py-3.5 text-[#546A80]">
                    {(() => {
                      const inv = doc.linkedInvoiceId
                        ? invoices.find((i) => i.id === doc.linkedInvoiceId)
                        : undefined;
                      if (inv) return `${inv.invoiceNumber} · ${inv.clientCompany}`;
                      return doc.linkedClient || doc.linkedStaff || 'Unlinked';
                    })()}
                  </td>
                  <td className="px-5 py-3.5">
                    <button
                      onClick={() => onTogglePin(doc.id)}
                      className={`inline-flex items-center gap-1 text-xs font-medium ${
                        doc.pinnedOffline
                          ? 'text-[#2E6FA3]'
                          : 'text-[#94A4B5] hover:text-[#546A80]'
                      }`}
                    >
                      <Pin className="h-3.5 w-3.5" />
                      {doc.pinnedOffline ? 'Pinned' : 'Pin'}
                    </button>
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="inline-flex items-center justify-end gap-2">
                      {role !== 'MACHINE_OPERATOR' && (
                        <button
                          onClick={() => onDownloadDoc(doc)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#DCE5EE] bg-white px-2.5 py-1 font-medium text-[#546A80] hover:border-[#79B3DB] hover:text-[#112336]"
                        >
                          <Download className="h-3 w-3" />
                          {t('doc.download')}
                        </button>
                      )}
                      {isCad &&
                      doc.status === 'Approved' &&
                      (role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'DESIGNER') ? (
                        <button
                          onClick={() => {
                            const hasLinked =
                              doc.linkedInvoiceId && invoices.some((i) => i.id === doc.linkedInvoiceId);
                            if (hasLinked && activeMachines.length <= 1) {
                              onQueueForCypCut(doc, doc.linkedInvoiceId, defaultMachineId);
                            } else {
                              setQueueTargetDoc(doc);
                              setQueueInvoiceId(hasLinked ? doc.linkedInvoiceId || '' : '');
                              setQueueMachineId(defaultMachineId);
                            }
                          }}
                          className="rounded-lg border border-[#DCE5EE] bg-white px-2.5 py-1 font-medium text-[#1E4E79] hover:border-[#79B3DB]"
                        >
                          {t('doc.sendCypcut')}
                        </button>
                      ) : null}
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
};

interface StaffProps {
  staff: StaffMember[];
  role: UserRole;
  isOffline: boolean;
  onAddStaff: (member: Omit<StaffMember, 'id' | 'code'>) => void;
  onUpdateStaff: (
    staffId: string,
    data: {
      name: string;
      designation: string;
      department: StaffMember['department'];
      shift: StaffMember['shift'];
      phone: string;
      skills: string[];
      status: StaffMember['status'];
    }
  ) => void;
  onDeleteStaff: (staffId: string) => void;
}

export const StaffView: React.FC<StaffProps> = ({
  staff,
  role,
  isOffline,
  onAddStaff,
  onUpdateStaff,
  onDeleteStaff,
}) => {
  const { t } = useI18n();
  const [dept, setDept] = useState<string>('All');
  const [formMode, setFormMode] = useState<'none' | 'add' | 'edit'>('none');
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [staffForm, setStaffForm] = useState({
    name: '',
    designation: 'CNC Bending Operator',
    department: 'Bending Bay' as StaffMember['department'],
    shift: 'Day Shift' as StaffMember['shift'],
    phone: '+92 300 123 4567',
    skills: 'SENFENG BDE16032',
    status: 'Active' as StaffMember['status'],
  });

  const canManage = role === 'SUPER_ADMIN' || role === 'ADMIN';

  const visibleStaff = staff.filter((s) => {
    if (role === 'MACHINE_OPERATOR') return s.code === 'QF-001';
    if (role === 'DESIGNER') return s.code === 'QF-003';
    if (dept !== 'All' && s.department !== dept) return false;
    return true;
  });

  const openAddForm = () => {
    setEditingStaffId(null);
    setStaffForm({
      name: '',
      designation: 'CNC Bending Operator',
      department: 'Bending Bay',
      shift: 'Day Shift',
      phone: '+92 300 123 4567',
      skills: 'SENFENG BDE16032',
      status: 'Active',
    });
    setFormMode('add');
  };

  const openEditForm = (member: StaffMember) => {
    setEditingStaffId(member.id);
    setStaffForm({
      name: member.name,
      designation: member.designation,
      department: member.department,
      shift: member.shift,
      phone: member.phone,
      skills: member.skills.join(', '),
      status: member.status,
    });
    setFormMode('edit');
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffForm.name.trim()) return;
    const parsedSkills = staffForm.skills
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (formMode === 'edit' && editingStaffId) {
      onUpdateStaff(editingStaffId, {
        name: staffForm.name.trim(),
        designation: staffForm.designation.trim(),
        department: staffForm.department,
        shift: staffForm.shift,
        phone: staffForm.phone.trim(),
        skills: parsedSkills,
        status: staffForm.status,
      });
    } else {
      onAddStaff({
        name: staffForm.name.trim(),
        designation: staffForm.designation.trim(),
        department: staffForm.department,
        shift: staffForm.shift,
        phone: staffForm.phone.trim(),
        skills: parsedSkills,
        status: staffForm.status,
        attendanceToday: 'Present',
        overtimeHours: 0,
        monthlySalary: 0,
        pendingSync: isOffline,
      });
    }
    setFormMode('none');
    setEditingStaffId(null);
  };

  // FULL PAGE: ADD OR EDIT STAFF (NO SALARY FIELD)
  if (formMode !== 'none') {
    const isEdit = formMode === 'edit';
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-3 border-b border-[#E5ECF3] pb-4">
          <button
            type="button"
            onClick={() => {
              setFormMode('none');
              setEditingStaffId(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-1.5 text-xs font-medium text-[#475D73] hover:border-[#79B3DB]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t('inv.back')}
          </button>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#112336]">
              {isEdit ? t('staff.edit') : t('staff.add')}
            </h1>
            <p className="text-xs text-[#64788E]">
              {isEdit
                ? 'Update employee profile, department, shift, and assigned machines.'
                : 'Create a new employee profile and assign department and shift.'}
            </p>
          </div>
        </div>

        <form
          onSubmit={handleSubmitForm}
          className="max-w-3xl rounded-xl border border-[#E5ECF3] bg-white p-4 sm:p-6"
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
                Full Name *
              </label>
              <input
                required
                value={staffForm.name}
                onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
                placeholder="Arslan Siddiqui"
                className="w-full rounded-lg border border-[#DCE5EE] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
                Designation
              </label>
              <input
                value={staffForm.designation}
                onChange={(e) => setStaffForm({ ...staffForm, designation: e.target.value })}
                placeholder="CNC Bending Operator"
                className="w-full rounded-lg border border-[#DCE5EE] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#546A80]">Department</label>
              <select
                value={staffForm.department}
                onChange={(e) =>
                  setStaffForm({
                    ...staffForm,
                    department: e.target.value as StaffMember['department'],
                  })
                }
                className="w-full rounded-lg border border-[#DCE5EE] bg-white px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
              >
                <option>CNC Laser</option>
                <option>Bending Bay</option>
                <option>Admin &amp; Accounts</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#546A80]">Shift</label>
              <select
                value={staffForm.shift}
                onChange={(e) =>
                  setStaffForm({ ...staffForm, shift: e.target.value as StaffMember['shift'] })
                }
                className="w-full rounded-lg border border-[#DCE5EE] bg-white px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
              >
                <option>Day Shift</option>
                <option>Night Shift</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#546A80]">Phone</label>
              <input
                value={staffForm.phone}
                onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })}
                className="font-mono-tech w-full rounded-lg border border-[#DCE5EE] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#546A80]">Status</label>
              <select
                value={staffForm.status}
                onChange={(e) =>
                  setStaffForm({ ...staffForm, status: e.target.value as StaffMember['status'] })
                }
                className="w-full rounded-lg border border-[#DCE5EE] bg-white px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
              >
                <option value="Active">Active</option>
                <option value="On Leave">On Leave</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
                Skills / Machines (comma-separated)
              </label>
              <input
                value={staffForm.skills}
                onChange={(e) => setStaffForm({ ...staffForm, skills: e.target.value })}
                placeholder="CypCut, AORE Laser, SENFENG BDE16032"
                className="w-full rounded-lg border border-[#DCE5EE] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-6 flex flex-col-reverse gap-2 border-t border-[#EEF3F8] pt-4 sm:flex-row sm:justify-end sm:gap-2.5">
            <button
              type="button"
              onClick={() => {
                setFormMode('none');
                setEditingStaffId(null);
              }}
              className="min-h-[42px] rounded-lg border border-[#DCE5EE] px-4 py-2 text-xs font-medium text-[#546A80] sm:min-h-0"
            >
              {t('inv.cancel')}
            </button>
            <button
              type="submit"
              className="min-h-[42px] rounded-lg bg-[#2E6FA3] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1E4E79] sm:min-h-0"
            >
              {isEdit ? t('inv.save') : 'Save Employee'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-[#112336] sm:text-xl">
            {t('staff.title')}
          </h1>
          <p className="mt-0.5 text-xs text-[#64788E]">{t('staff.sub')}</p>
        </div>
        {canManage && (
          <button
            onClick={openAddForm}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E6FA3] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#1E4E79]"
          >
            <Plus className="h-3.5 w-3.5" />
            {t('staff.add')}
          </button>
        )}
      </div>

      {role !== 'MACHINE_OPERATOR' && role !== 'DESIGNER' && (
        <div className="no-scrollbar flex gap-1 overflow-x-auto pb-0.5">
          {['All', 'CNC Laser', 'Bending Bay', 'Admin & Accounts'].map((d) => (
            <button
              key={d}
              onClick={() => setDept(d)}
              className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                dept === d
                  ? 'bg-[#EBF4FB] font-semibold text-[#1E4E79]'
                  : 'text-[#64788E] hover:text-[#112336]'
              }`}
            >
              {d}
            </button>
          ))}
        </div>
      )}

      {/* Mobile Staff Cards */}
      <div className="space-y-3 md:hidden">
        {visibleStaff.map((member) => (
          <div
            key={member.id}
            className="rounded-xl border border-[#E5ECF3] bg-white p-4 text-xs shadow-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-[#112336]">{member.name}</div>
                <div className="mt-0.5 text-[11px] text-[#8396A8]">
                  <span className="font-mono-tech">{member.code}</span> · {member.designation}
                </div>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  member.status === 'Active'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-amber-50 text-amber-700'
                }`}
              >
                {member.status}
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-lg bg-[#FAFBFD] p-2.5 text-[11px] text-[#546A80]">
              <div>
                <span className="block text-[10px] text-[#8396A8]">Department</span>
                <span className="font-medium text-[#112336]">{member.department}</span>
              </div>
              <div>
                <span className="block text-[10px] text-[#8396A8]">Shift</span>
                <span className="font-medium text-[#112336]">{member.shift}</span>
              </div>
              {member.phone && (
                <div className="col-span-2">
                  <span className="block text-[10px] text-[#8396A8]">Phone</span>
                  <a
                    href={`tel:${member.phone.replace(/\s+/g, '')}`}
                    className="font-mono-tech font-medium text-[#2E6FA3]"
                  >
                    {member.phone}
                  </a>
                </div>
              )}
            </div>

            {canManage && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#F1F5F9] pt-3">
                <button
                  type="button"
                  onClick={() => openEditForm(member)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-2 font-medium text-[#475D73]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  {t('common.edit')}
                </button>
                {confirmDeleteId === member.id ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteStaff(member.id);
                        setConfirmDeleteId(null);
                      }}
                      className="rounded-lg bg-rose-600 px-3 py-2 font-semibold text-white"
                    >
                      {t('common.confirmDelete')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded-lg border border-[#DCE5EE] px-2.5 py-2 text-[#64788E]"
                    >
                      {t('inv.cancel')}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(member.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-2 font-medium text-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t('common.delete')}
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Desktop Staff Table (No Salary Column, with Edit & Delete) */}
      <div className="hidden overflow-x-auto rounded-xl border border-[#E5ECF3] bg-white md:block">
        <table className="w-full text-start text-xs">
          <thead>
            <tr className="border-b border-[#EEF3F8] text-[#64788E]">
              <th className="px-5 py-3 font-medium">Employee</th>
              <th className="px-5 py-3 font-medium">Department</th>
              <th className="px-5 py-3 font-medium">Shift</th>
              <th className="px-5 py-3 font-medium">Phone</th>
              <th className="px-5 py-3 font-medium">Status</th>
              {canManage && <th className="px-5 py-3 text-end font-medium">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {visibleStaff.map((member) => (
              <tr key={member.id} className="hover:bg-[#FAFBFD]">
                <td className="px-5 py-3.5">
                  <div className="font-semibold text-[#112336]">{member.name}</div>
                  <div className="mt-0.5 text-[11px] text-[#8396A8]">
                    <span className="font-mono-tech">{member.code}</span> · {member.designation}
                  </div>
                </td>
                <td className="px-5 py-3.5 text-[#546A80]">{member.department}</td>
                <td className="px-5 py-3.5 text-[#546A80]">{member.shift}</td>
                <td className="font-mono-tech px-5 py-3.5 text-[#546A80]">{member.phone || '—'}</td>
                <td className="px-5 py-3.5">
                  <span
                    className={`font-medium ${
                      member.status === 'Active' ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {member.status}
                  </span>
                </td>
                {canManage && (
                  <td className="px-5 py-3.5 text-end">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditForm(member)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#DCE5EE] bg-white px-2.5 py-1 font-medium text-[#475D73] hover:border-[#79B3DB] hover:text-[#112336]"
                      >
                        <Pencil className="h-3 w-3" />
                        {t('common.edit')}
                      </button>
                      {confirmDeleteId === member.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteStaff(member.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded-lg bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-700"
                          >
                            {t('common.confirmDelete')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-[#DCE5EE] px-2 py-1 text-[#64788E]"
                          >
                            {t('inv.cancel')}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(member.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#DCE5EE] bg-white px-2.5 py-1 font-medium text-rose-700 hover:border-rose-300 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          {t('common.delete')}
                        </button>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
