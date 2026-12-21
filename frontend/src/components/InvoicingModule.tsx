import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../lib/i18n';
import {
  AuditLogEntry,
  BasicRate,
  Invoice,
  InvoiceLineItem,
  PaymentRecord,
  UserRole,
  getInvoiceConfirmedPaid,
  getInvoiceConfirmedPct,
  getInvoiceRecordedPaid,
  getInvoiceSubtotal,
  getInvoiceTotal,
} from '../types';

interface DraftLine {
  rateId: string;
  description: string;
  runningFeet: number;
  // Preserved snapshot when editing an older document whose rate changed or was removed
  customMaterial?: string;
  customGauge?: string;
  customProcess?: 'CNC Cutting' | 'CNC Bending';
  customRatePerFoot?: number;
}

interface InvoiceMutationData {
  docType: 'Quotation' | 'Invoice';
  clientCompany: string;
  clientName: string;
  clientTaxId: string;
  items: Omit<InvoiceLineItem, 'id'>[];
  adjustmentAmount?: number;
  adjustmentNote?: string;
  taxRatePct?: number;
}

interface Props {
  invoices: Invoice[];
  basicRates: BasicRate[];
  auditLogs: AuditLogEntry[];
  role: UserRole;
  isOffline: boolean;
  onAddRate: (rate: Omit<BasicRate, 'id' | 'updatedAt'>) => void;
  onUpdateRate: (rateId: string, ratePerFoot: number) => void;
  onDeleteRate: (rateId: string) => void;
  onCreateInvoice: (data: InvoiceMutationData) => void;
  onUpdateInvoice: (invoiceId: string, data: Omit<InvoiceMutationData, 'docType'>) => void;
  onDeleteInvoice: (invoiceId: string) => void;
  onConvertQuotation: (invoiceId: string) => void;
  onRecordPayment: (
    invoiceId: string,
    payment: Omit<PaymentRecord, 'id' | 'recordedBy' | 'confirmationStatus'> & {
      confirmImmediately?: boolean;
    }
  ) => void;
  onConfirmPayment: (invoiceId: string, paymentId: string) => void;
  onReversePayment: (invoiceId: string, paymentId: string) => void;
  onExportFinanceAudit: () => void;
}

export const InvoicingModule: React.FC<Props> = ({
  invoices,
  basicRates,
  auditLogs,
  role,
  isOffline,
  onAddRate,
  onUpdateRate,
  onDeleteRate,
  onCreateInvoice,
  onUpdateInvoice,
  onDeleteInvoice,
  onConvertQuotation,
  onRecordPayment,
  onConfirmPayment,
  onReversePayment,
  onExportFinanceAudit,
}) => {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<'quotations' | 'invoices' | 'confirmations' | 'rates'>(
    'invoices'
  );
  const [activePage, setActivePage] = useState<'list' | 'editor' | 'payment' | 'preview'>('list');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);

  // Filters & Inline Confirmations
  const [searchQuery, setSearchQuery] = useState('');
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<
    'all' | 'hold' | 'unlocked' | 'paid'
  >('all');
  const [ledgerFilter, setLedgerFilter] = useState<'all' | 'CONFIRMED' | 'REVERSED'>('all');
  const [rateWorkFilter, setRateWorkFilter] = useState<'All' | 'CNC Cutting' | 'CNC Bending'>('All');
  const [confirmDeleteDocId, setConfirmDeleteDocId] = useState<string | null>(null);
  const [confirmReversePayId, setConfirmReversePayId] = useState<string | null>(null);

  // Basic Rate Setup Form & Inline Edit State
  const [newRate, setNewRate] = useState({
    material: 'Mild Steel (MS)',
    gauge: '12G (2.5 mm)',
    machineWork: 'CNC Cutting' as 'CNC Cutting' | 'CNC Bending',
    ratePerFoot: 290,
  });
  const [editingRateId, setEditingRateId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState<number>(0);

  // Full-Page Create / Edit Quotation or Invoice State
  const [docType, setDocType] = useState<'Quotation' | 'Invoice'>('Quotation');
  const [clientCompany, setClientCompany] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientTaxId, setClientTaxId] = useState('NTN-4490122-5');
  const [applyGst, setApplyGst] = useState(false);
  const [gstRatePct, setGstRatePct] = useState(18);
  const [adjSign, setAdjSign] = useState<'+' | '-'>('+');
  const [adjValue, setAdjValue] = useState<number>(0);
  const [adjNote, setAdjNote] = useState('');
  const [draftLines, setDraftLines] = useState<DraftLine[]>([
    {
      rateId: basicRates[0]?.id || '',
      description: 'CNC Architectural Work',
      runningFeet: 100,
    },
  ]);

  // Full-Page Record Payment State
  const [newPay, setNewPay] = useState({
    amount: 0,
    method: 'Bank Transfer' as PaymentRecord['method'],
    reference: '',
    date: new Date().toISOString().slice(0, 10),
    confirmImmediately: false,
  });

  const canCreateOrRecord =
    role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'ACCOUNTANT';
  const isAdmin = role === 'SUPER_ADMIN' || role === 'ADMIN';

  const selectedInvoice = useMemo(
    () => invoices.find((i) => i.id === selectedInvoiceId) || null,
    [invoices, selectedInvoiceId]
  );

  const editingInvoice = useMemo(
    () => invoices.find((i) => i.id === editingInvoiceId) || null,
    [invoices, editingInvoiceId]
  );

  const rateMap = useMemo(() => {
    const map = new Map<string, BasicRate>();
    basicRates.forEach((r) => map.set(r.id, r));
    return map;
  }, [basicRates]);

  // Derived collections
  const quotations = useMemo(
    () => invoices.filter((i) => i.docType === 'Quotation'),
    [invoices]
  );
  const billedInvoices = useMemo(
    () => invoices.filter((i) => i.docType === 'Invoice'),
    [invoices]
  );

  // Flattened payment confirmation entries across all invoices
  const allPaymentEntries = useMemo(() => {
    return billedInvoices
      .flatMap((inv) =>
        inv.payments.map((pay) => ({
          invoice: inv,
          payment: pay,
          invoiceTotal: getInvoiceTotal(inv),
          currentConfirmed: getInvoiceConfirmedPaid(inv),
          currentPct: getInvoiceConfirmedPct(inv),
        }))
      )
      .sort((a, b) => (b.payment.date > a.payment.date ? 1 : -1));
  }, [billedInvoices]);

  const pendingConfirmations = useMemo(
    () => allPaymentEntries.filter((e) => e.payment.confirmationStatus === 'PENDING'),
    [allPaymentEntries]
  );

  const settledPayments = useMemo(
    () =>
      allPaymentEntries.filter((e) => {
        if (e.payment.confirmationStatus === 'PENDING') return false;
        if (ledgerFilter !== 'all' && e.payment.confirmationStatus !== ledgerFilter) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          return (
            e.invoice.invoiceNumber.toLowerCase().includes(q) ||
            e.invoice.clientCompany.toLowerCase().includes(q) ||
            e.payment.reference.toLowerCase().includes(q)
          );
        }
        return true;
      }),
    [allPaymentEntries, ledgerFilter, searchQuery]
  );

  const pendingAmountSum = pendingConfirmations.reduce((s, e) => s + e.payment.amount, 0);
  const confirmedAmountSum = allPaymentEntries
    .filter((e) => e.payment.confirmationStatus === 'CONFIRMED')
    .reduce((s, e) => s + e.payment.amount, 0);
  const onHoldInvoiceCount = billedInvoices.filter((inv) => getInvoiceConfirmedPct(inv) < 50).length;

  // Filtered Quotations & Invoices
  const filteredQuotations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return quotations.filter((inv) => {
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.clientCompany.toLowerCase().includes(q) ||
        inv.clientName.toLowerCase().includes(q)
      );
    });
  }, [quotations, searchQuery]);

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return billedInvoices.filter((inv) => {
      const total = getInvoiceTotal(inv);
      const confirmed = getInvoiceConfirmedPaid(inv);
      const pct = getInvoiceConfirmedPct(inv);
      if (invoiceStatusFilter === 'hold' && pct >= 50) return false;
      if (invoiceStatusFilter === 'unlocked' && (pct < 50 || confirmed >= total)) return false;
      if (invoiceStatusFilter === 'paid' && confirmed < total) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.clientCompany.toLowerCase().includes(q) ||
        inv.clientName.toLowerCase().includes(q)
      );
    });
  }, [billedInvoices, invoiceStatusFilter, searchQuery]);

  const filteredRates = useMemo(() => {
    return basicRates.filter((r) => {
      if (rateWorkFilter !== 'All' && r.machineWork !== rateWorkFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return r.material.toLowerCase().includes(q) || r.gauge.toLowerCase().includes(q);
      }
      return true;
    });
  }, [basicRates, rateWorkFilter, searchQuery]);

  // Open Full-Page Create
  const openCreatePage = (type: 'Quotation' | 'Invoice') => {
    setEditingInvoiceId(null);
    setDocType(type);
    setClientCompany('');
    setClientName('');
    setClientTaxId('');
    setApplyGst(false);
    setGstRatePct(18);
    setAdjSign('+');
    setAdjValue(0);
    setAdjNote('');
    setDraftLines([
      {
        rateId: basicRates[0]?.id || '',
        description: 'Doors / Facade CNC Work',
        runningFeet: 100,
      },
    ]);
    setActivePage('editor');
  };

  // Open Full-Page Edit (Pre-populated)
  const openEditPage = (inv: Invoice) => {
    setEditingInvoiceId(inv.id);
    setDocType(inv.docType);
    setClientCompany(inv.clientCompany);
    setClientName(inv.clientName);
    setClientTaxId(inv.clientTaxId);
    setApplyGst(inv.taxRatePct > 0);
    setGstRatePct(inv.taxRatePct > 0 ? inv.taxRatePct : 18);
    const adj = inv.adjustmentAmount || 0;
    setAdjSign(adj < 0 ? '-' : '+');
    setAdjValue(Math.abs(adj));
    setAdjNote(inv.adjustmentNote || '');
    setDraftLines(
      inv.items.map((item) => {
        const matched = basicRates.find(
          (r) =>
            r.material === item.material &&
            r.gauge === item.gauge &&
            r.machineWork === item.process &&
            r.ratePerFoot === item.unitPrice
        );
        if (matched) {
          return {
            rateId: matched.id,
            description: item.description,
            runningFeet: item.qty,
          };
        }
        return {
          rateId: '__custom__',
          description: item.description,
          runningFeet: item.qty,
          customMaterial: item.material,
          customGauge: item.gauge,
          customProcess: item.process,
          customRatePerFoot: item.unitPrice,
        };
      })
    );
    setActivePage('editor');
  };

  const openPaymentPage = (inv: Invoice) => {
    const total = getInvoiceTotal(inv);
    const recorded = getInvoiceRecordedPaid(inv);
    const confirmed = getInvoiceConfirmedPaid(inv);
    const balance = Math.max(0, total - confirmed);
    const unlockGap = Math.max(0, Math.ceil(total * 0.5) - recorded);
    setSelectedInvoiceId(inv.id);
    setNewPay({
      amount: unlockGap > 0 ? unlockGap : balance,
      method: 'Bank Transfer',
      reference: '',
      date: new Date().toISOString().slice(0, 10),
      confirmImmediately: false,
    });
    setActivePage('payment');
  };

  const openPreviewPage = (inv: Invoice) => {
    setSelectedInvoiceId(inv.id);
    setActivePage('preview');
  };

  const getLineUnitPrice = (line: DraftLine): number => {
    if (line.rateId === '__custom__') return line.customRatePerFoot || 0;
    return rateMap.get(line.rateId)?.ratePerFoot || 0;
  };

  const draftSubtotal = useMemo(() => {
    return draftLines.reduce(
      (sum, line) => sum + getLineUnitPrice(line) * Math.max(0, line.runningFeet),
      0
    );
  }, [draftLines, rateMap]);

  const signedAdjustment = adjValue > 0 ? (adjSign === '+' ? adjValue : -adjValue) : 0;
  const draftAdjustedSubtotal = Math.max(0, draftSubtotal + signedAdjustment);
  const effectiveGstPct = applyGst ? Math.max(0, gstRatePct) : 0;
  const draftGstAmount = Math.round(draftAdjustedSubtotal * (effectiveGstPct / 100));
  const draftTotalWithTax = draftAdjustedSubtotal + draftGstAmount;

  const handleAddRateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !newRate.material.trim() || !newRate.gauge.trim() || newRate.ratePerFoot <= 0) {
      return;
    }
    onAddRate({
      material: newRate.material.trim(),
      gauge: newRate.gauge.trim(),
      machineWork: newRate.machineWork,
      ratePerFoot: Number(newRate.ratePerFoot),
    });
    setNewRate({
      material: 'Mild Steel (MS)',
      gauge: '',
      machineWork: 'CNC Cutting',
      ratePerFoot: 250,
    });
  };

  const handleEditorSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientCompany.trim() || draftLines.length === 0) return;

    const builtItems: Omit<InvoiceLineItem, 'id'>[] = draftLines
      .map((line) => {
        if (line.runningFeet <= 0) return null;
        if (line.rateId === '__custom__' && line.customRatePerFoot) {
          return {
            description: line.description.trim() || `${line.customMaterial} ${line.customProcess}`,
            material: line.customMaterial || 'Mild Steel (MS)',
            gauge: line.customGauge || '10G (3.0 mm)',
            process: line.customProcess || 'CNC Cutting',
            qty: Number(line.runningFeet),
            unit: 'rft',
            unitPrice: line.customRatePerFoot,
          };
        }
        const rate = rateMap.get(line.rateId);
        if (!rate) return null;
        return {
          description: line.description.trim() || `${rate.material} ${rate.machineWork}`,
          material: rate.material,
          gauge: rate.gauge,
          process: rate.machineWork,
          qty: Number(line.runningFeet),
          unit: 'rft',
          unitPrice: rate.ratePerFoot,
        };
      })
      .filter((x): x is Omit<InvoiceLineItem, 'id'> => x !== null);

    if (builtItems.length === 0) return;

    if (editingInvoiceId) {
      onUpdateInvoice(editingInvoiceId, {
        clientCompany: clientCompany.trim(),
        clientName: clientName.trim() || 'Procurement Desk',
        clientTaxId: clientTaxId.trim(),
        items: builtItems,
        adjustmentAmount: signedAdjustment,
        adjustmentNote: adjNote.trim() || undefined,
        taxRatePct: effectiveGstPct,
      });
    } else {
      onCreateInvoice({
        docType,
        clientCompany: clientCompany.trim(),
        clientName: clientName.trim() || 'Procurement Desk',
        clientTaxId: clientTaxId.trim(),
        items: builtItems,
        adjustmentAmount: signedAdjustment,
        adjustmentNote: adjNote.trim() || undefined,
        taxRatePct: effectiveGstPct,
      });
    }

    setActivePage('list');
    setEditingInvoiceId(null);
    setSubTab(docType === 'Quotation' ? 'quotations' : 'invoices');
  };

  const handleRecordPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice || newPay.amount <= 0) return;
    onRecordPayment(selectedInvoice.id, {
      amount: Number(newPay.amount),
      method: newPay.method,
      reference: newPay.reference.trim() || `REF-${Math.floor(100000 + Math.random() * 900000)}`,
      date: newPay.date,
      confirmImmediately: isAdmin ? newPay.confirmImmediately : false,
    });
    setActivePage('list');
    setSubTab(newPay.confirmImmediately && isAdmin ? 'invoices' : 'confirmations');
  };

  // =========================================================================
  // FULL PAGE 1: CREATE OR EDIT QUOTATION / INVOICE
  // =========================================================================
  if (activePage === 'editor') {
    const isEditing = Boolean(editingInvoiceId);
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5ECF3] pb-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setActivePage('list');
                setEditingInvoiceId(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-1.5 text-xs font-medium text-[#475D73] hover:border-[#79B3DB] hover:text-[#112336]"
            >
              <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
              {t('inv.back')}
            </button>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-[#112336]">
                {isEditing
                  ? `Edit ${editingInvoice?.docType} · ${editingInvoice?.invoiceNumber}`
                  : `New ${docType}`}
              </h1>
              <p className="text-xs text-[#64788E]">
                Priced automatically from Admin&apos;s Basic Rate Setup (PKR / running foot).
              </p>
            </div>
          </div>

          {!isEditing && (
            <div className="inline-flex rounded-lg border border-[#E5ECF3] bg-white p-1 text-xs">
              {(['Quotation', 'Invoice'] as const).map((typeOption) => (
                <button
                  key={typeOption}
                  type="button"
                  onClick={() => setDocType(typeOption)}
                  className={`rounded-md px-3.5 py-1.5 font-semibold transition ${
                    docType === typeOption
                      ? 'bg-[#EBF4FB] text-[#1E4E79]'
                      : 'text-[#64788E] hover:text-[#112336]'
                  }`}
                >
                  {typeOption}
                </button>
              ))}
            </div>
          )}
        </div>

        <form onSubmit={handleEditorSubmit} className="space-y-5 sm:space-y-6">
          {/* Client Details Card */}
          <div className="rounded-xl border border-[#E5ECF3] bg-white p-4 sm:p-6">
            <h2 className="mb-4 text-sm font-semibold text-[#112336]">Client Information</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
                  Client Company *
                </label>
                <input
                  required
                  value={clientCompany}
                  onChange={(e) => setClientCompany(e.target.value)}
                  placeholder="Horizon Villas & Developers"
                  className="w-full rounded-lg border border-[#DCE5EE] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
                  Contact Person
                </label>
                <input
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Salman Tariq"
                  className="w-full rounded-lg border border-[#DCE5EE] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
                  NTN / Tax ID (Optional)
                </label>
                <input
                  value={clientTaxId}
                  onChange={(e) => setClientTaxId(e.target.value)}
                  placeholder="NTN-4490122-5"
                  className="font-mono-tech w-full rounded-lg border border-[#DCE5EE] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Rate-Driven Line Items Card */}
          <div className="rounded-xl border border-[#E5ECF3] bg-white p-4 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#112336]">Fabrication Line Items</h2>
                <p className="text-xs text-[#64788E]">
                  Select Material, Gauge, and Machine Work — Rate per foot fills automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDraftLines((prev) => [
                    ...prev,
                    {
                      rateId: basicRates[0]?.id || '',
                      description: 'CNC Bending / Cutting',
                      runningFeet: 50,
                    },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-[#DCE5EE] bg-white px-3 py-1.5 text-xs font-semibold text-[#1E4E79] hover:border-[#79B3DB]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Line
              </button>
            </div>

            <div className="space-y-3">
              {draftLines.map((line, idx) => {
                const unitPrice = getLineUnitPrice(line);
                const lineTotal = unitPrice * Math.max(0, line.runningFeet);
                return (
                  <div
                    key={idx}
                    className="grid items-end gap-3 rounded-lg border border-[#EEF3F8] bg-[#FAFBFD] p-4 sm:grid-cols-12"
                  >
                    <div className="sm:col-span-5">
                      <label className="mb-1 block text-[11px] font-medium text-[#64788E]">
                        Material · Gauge · Machine Work
                      </label>
                      <select
                        value={line.rateId}
                        onChange={(e) =>
                          setDraftLines((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, rateId: e.target.value } : item
                            )
                          )
                        }
                        className="w-full rounded-lg border border-[#DCE5EE] bg-white px-3 py-2 text-xs focus:border-[#4F94C4] focus:outline-none"
                      >
                        {line.rateId === '__custom__' && (
                          <option value="__custom__">
                            {line.customMaterial} · {line.customGauge} · {line.customProcess} (PKR{' '}
                            {line.customRatePerFoot}/ft — Saved Rate)
                          </option>
                        )}
                        {basicRates.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.material} · {r.gauge} · {r.machineWork} (PKR {r.ratePerFoot}/ft)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-[11px] font-medium text-[#64788E]">
                        Job Description
                      </label>
                      <input
                        value={line.description}
                        onChange={(e) =>
                          setDraftLines((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, description: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Doors / Railings / Facade..."
                        className="w-full rounded-lg border border-[#DCE5EE] bg-white px-3 py-2 text-xs focus:border-[#4F94C4] focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[11px] font-medium text-[#64788E]">
                        Running Feet (rft)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={line.runningFeet}
                        onChange={(e) =>
                          setDraftLines((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, runningFeet: Number(e.target.value) }
                                : item
                            )
                          )
                        }
                        className="font-mono-tech w-full rounded-lg border border-[#DCE5EE] bg-white px-3 py-2 text-xs focus:border-[#4F94C4] focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center justify-between sm:col-span-2 sm:flex-col sm:items-end">
                      <div className="text-end">
                        <div className="font-mono-tech text-[11px] text-[#8396A8]">
                          {unitPrice ? `PKR ${unitPrice}/ft` : '—'}
                        </div>
                        <div className="font-mono-tech text-sm font-bold text-[#112336]">
                          PKR {lineTotal.toLocaleString()}
                        </div>
                      </div>
                      {draftLines.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraftLines((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="mt-1 text-[11px] text-rose-600 hover:underline"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Situational Adjustment (+/-), Optional GST & Totals */}
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="rounded-xl border border-[#E5ECF3] bg-white p-4 sm:p-6 lg:col-span-7">
              <h2 className="mb-4 text-sm font-semibold text-[#112336]">
                Adjustments &amp; Tax (Optional)
              </h2>

              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
                    Situational Adjustment (+ / −)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex overflow-hidden rounded-lg border border-[#DCE5EE] bg-white">
                      <button
                        type="button"
                        onClick={() => setAdjSign('+')}
                        className={`px-3 py-2 font-mono-tech text-xs font-bold transition ${
                          adjSign === '+'
                            ? 'bg-[#2E6FA3] text-white'
                            : 'text-[#546A80] hover:bg-[#F5F8FB]'
                        }`}
                      >
                        +
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdjSign('-')}
                        className={`px-3 py-2 font-mono-tech text-xs font-bold transition ${
                          adjSign === '-'
                            ? 'bg-amber-500 text-white'
                            : 'text-[#546A80] hover:bg-[#F5F8FB]'
                        }`}
                      >
                        −
                      </button>
                    </div>
                    <input
                      type="number"
                      min={0}
                      value={adjValue || ''}
                      onChange={(e) => setAdjValue(Math.max(0, Number(e.target.value)))}
                      placeholder="Amount (PKR)"
                      className="font-mono-tech min-w-[120px] flex-1 rounded-lg border border-[#DCE5EE] px-3 py-2 text-xs focus:border-[#4F94C4] focus:outline-none sm:w-36 sm:flex-none"
                    />
                    <input
                      value={adjNote}
                      onChange={(e) => setAdjNote(e.target.value)}
                      placeholder="Reason (e.g. Urgent rush / Bulk discount)"
                      className="w-full rounded-lg border border-[#DCE5EE] px-3 py-2 text-xs focus:border-[#4F94C4] focus:outline-none sm:min-w-[180px] sm:flex-1"
                    />
                  </div>
                </div>

                <div className="border-t border-[#EEF3F8] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#112336]">
                      <input
                        type="checkbox"
                        checked={applyGst}
                        onChange={(e) => setApplyGst(e.target.checked)}
                        className="h-4 w-4 accent-[#2E6FA3]"
                      />
                      Apply GST (Optional)
                    </label>

                    {applyGst ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-[#64788E]">GST Rate:</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={gstRatePct}
                          onChange={(e) => setGstRatePct(Number(e.target.value))}
                          className="font-mono-tech w-20 rounded-lg border border-[#DCE5EE] px-2.5 py-1.5 text-end text-xs"
                        />
                        <span className="font-mono-tech text-xs text-[#546A80]">%</span>
                      </div>
                    ) : (
                      <span className="text-xs text-[#8396A8]">No GST applied (0%)</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Summary Box */}
            <div className="flex flex-col justify-between rounded-xl border border-[#E5ECF3] bg-white p-4 sm:p-6 lg:col-span-5">
              <div className="space-y-2.5 text-xs">
                <h2 className="mb-3 text-sm font-semibold text-[#112336]">Summary</h2>
                <div className="flex justify-between text-[#546A80]">
                  <span>Base Subtotal</span>
                  <span className="font-mono-tech font-medium text-[#112336]">
                    PKR {draftSubtotal.toLocaleString()}
                  </span>
                </div>
                {signedAdjustment !== 0 && (
                  <div className="flex justify-between text-[#546A80]">
                    <span>Adjustment{adjNote ? ` (${adjNote})` : ''}</span>
                    <span
                      className={`font-mono-tech font-semibold ${
                        signedAdjustment > 0 ? 'text-[#2E6FA3]' : 'text-amber-700'
                      }`}
                    >
                      {signedAdjustment > 0 ? '+' : '−'}PKR{' '}
                      {Math.abs(signedAdjustment).toLocaleString()}
                    </span>
                  </div>
                )}
                {effectiveGstPct > 0 && (
                  <div className="flex justify-between text-[#546A80]">
                    <span>GST ({effectiveGstPct}%)</span>
                    <span className="font-mono-tech font-medium text-[#112336]">
                      PKR {draftGstAmount.toLocaleString()}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-[#E5ECF3] pt-3 text-base font-bold text-[#112336]">
                  <span>Total{effectiveGstPct === 0 ? ' (No GST)' : ''}</span>
                  <span className="font-mono-tech text-[#2E6FA3]">
                    PKR {draftTotalWithTax.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between pt-1 text-[11px] text-[#64788E]">
                  <span>50% Deposit to Unlock CypCut</span>
                  <span className="font-mono-tech font-semibold">
                    PKR {Math.ceil(draftTotalWithTax * 0.5).toLocaleString()}
                  </span>
                </div>
              </div>

              <div className="mt-6 flex flex-col-reverse gap-2 border-t border-[#EEF3F8] pt-4 sm:flex-row sm:items-center sm:justify-end sm:gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setActivePage('list');
                    setEditingInvoiceId(null);
                  }}
                  className="rounded-lg border border-[#DCE5EE] px-4 py-2.5 text-xs font-medium text-[#546A80] hover:text-[#112336] sm:py-2"
                >
                  {t('inv.cancel')}
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#2E6FA3] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#1E4E79] sm:py-2"
                >
                  {isEditing ? `Update ${docType}` : `Save ${docType}`}
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>
    );
  }

  // =========================================================================
  // FULL PAGE 2: RECORD PAYMENT (WITH QUICK-FILL PRESETS & GATE IMPACT PREVIEW)
  // =========================================================================
  if (activePage === 'payment' && selectedInvoice) {
    const total = getInvoiceTotal(selectedInvoice);
    const confirmed = getInvoiceConfirmedPaid(selectedInvoice);
    const balance = Math.max(0, total - confirmed);
    const pct = getInvoiceConfirmedPct(selectedInvoice);
    const unlockTarget = Math.max(0, Math.ceil(total * 0.5) - confirmed);
    const projectedConfirmed = confirmed + Math.max(0, newPay.amount || 0);
    const projectedPct =
      total > 0 ? Math.min(100, Math.round((projectedConfirmed / total) * 100)) : 0;

    return (
      <div className="space-y-6">
        <div className="flex items-center gap-3 border-b border-[#E5ECF3] pb-4">
          <button
            type="button"
            onClick={() => setActivePage('list')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-1.5 text-xs font-medium text-[#475D73] hover:border-[#79B3DB]"
          >
            <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
            {t('inv.back')}
          </button>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#112336]">
              Record Payment · {selectedInvoice.invoiceNumber}
            </h1>
            <p className="text-xs text-[#64788E]">
              {selectedInvoice.clientCompany} — Verified 50% deposit automatically releases cutting files to CypCut.
            </p>
          </div>
        </div>

        <div className="grid gap-5 sm:gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleRecordPayment}
            className="rounded-xl border border-[#E5ECF3] bg-white p-4 sm:p-6 lg:col-span-7"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#112336]">Payment Details</h2>
              <div className="flex flex-wrap items-center gap-1.5">
                {unlockTarget > 0 && (
                  <button
                    type="button"
                    onClick={() => setNewPay({ ...newPay, amount: unlockTarget })}
                    className="rounded-lg border border-[#DCE5EE] bg-[#FAFBFD] px-2.5 py-1 text-[11px] font-medium text-[#1E4E79] hover:border-[#79B3DB]"
                  >
                    Fill 50% Target (PKR {unlockTarget.toLocaleString()})
                  </button>
                )}
                {balance > 0 && (
                  <button
                    type="button"
                    onClick={() => setNewPay({ ...newPay, amount: balance })}
                    className="rounded-lg border border-[#DCE5EE] bg-[#FAFBFD] px-2.5 py-1 text-[11px] font-medium text-[#1E4E79] hover:border-[#79B3DB]"
                  >
                    Full Balance (PKR {balance.toLocaleString()})
                  </button>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
                  Amount Received (PKR) *
                </label>
                <input
                  required
                  type="number"
                  min={1}
                  value={newPay.amount}
                  onChange={(e) => setNewPay({ ...newPay, amount: Number(e.target.value) })}
                  className="font-mono-tech w-full rounded-lg border border-[#DCE5EE] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
                  Payment Method
                </label>
                <select
                  value={newPay.method}
                  onChange={(e) =>
                    setNewPay({ ...newPay, method: e.target.value as PaymentRecord['method'] })
                  }
                  className="w-full rounded-lg border border-[#DCE5EE] bg-white px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
                >
                  <option>Bank Transfer</option>
                  <option>Cash</option>
                  <option>Cheque</option>
                  <option>Online</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
                  Reference / Slip Number
                </label>
                <input
                  value={newPay.reference}
                  onChange={(e) => setNewPay({ ...newPay, reference: e.target.value })}
                  placeholder="IBFT-883412 / Cash Receipt #"
                  className="font-mono-tech w-full rounded-lg border border-[#DCE5EE] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
                  Payment Date
                </label>
                <input
                  type="date"
                  value={newPay.date}
                  onChange={(e) => setNewPay({ ...newPay, date: e.target.value })}
                  className="font-mono-tech w-full rounded-lg border border-[#DCE5EE] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
                />
              </div>
            </div>

            {isAdmin && (
              <div className="mt-5 rounded-lg border border-[#DCE5EE] bg-[#FAFBFD] p-3.5">
                <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                  <input
                    type="checkbox"
                    checked={newPay.confirmImmediately}
                    onChange={(e) =>
                      setNewPay({ ...newPay, confirmImmediately: e.target.checked })
                    }
                    className="mt-0.5 h-4 w-4 accent-[#2E6FA3]"
                  />
                  <span>
                    <strong className="text-[#112336]">
                      Confirm bill payment immediately (Admin verified)
                    </strong>
                    <span className="mt-0.5 block text-[11px] text-[#64788E]">
                      Skip the pending queue and verify this slip right away. Uncheck to route to the Bill Confirmations tab first.
                    </span>
                  </span>
                </label>
              </div>
            )}

            <div className="mt-6 flex flex-col-reverse gap-2 border-t border-[#EEF3F8] pt-4 sm:flex-row sm:justify-end sm:gap-2.5">
              <button
                type="button"
                onClick={() => setActivePage('list')}
                className="rounded-lg border border-[#DCE5EE] px-4 py-2.5 text-xs font-medium text-[#546A80] sm:py-2"
              >
                {t('inv.cancel')}
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#2E6FA3] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1E4E79] sm:py-2"
              >
                {isAdmin && newPay.confirmImmediately
                  ? 'Record & Confirm Payment'
                  : 'Submit for Bill Confirmation'}
              </button>
            </div>
          </form>

          {/* Invoice Balance & Live Gate Impact Summary */}
          <div className="rounded-xl border border-[#E5ECF3] bg-white p-4 sm:p-6 lg:col-span-5">
            <h2 className="mb-4 text-sm font-semibold text-[#112336]">Bill Balance &amp; 50% Gate</h2>
            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between text-[#546A80]">
                <span>Invoice Total</span>
                <span className="font-mono-tech font-semibold text-[#112336]">
                  PKR {total.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between text-[#546A80]">
                <span>Currently Confirmed ({pct}%)</span>
                <span className="font-mono-tech font-semibold text-emerald-700">
                  PKR {confirmed.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between border-t border-[#EEF3F8] pt-2.5 text-sm font-bold text-[#112336]">
                <span>Remaining Balance</span>
                <span className="font-mono-tech text-[#2E6FA3]">
                  PKR {balance.toLocaleString()}
                </span>
              </div>
            </div>

            {/* Live Impact Bar */}
            <div className="mt-4 rounded-lg border border-[#EEF3F8] bg-[#FAFBFD] p-3.5 text-xs">
              <div className="flex items-center justify-between font-medium">
                <span className="text-[#546A80]">After Confirmation</span>
                <span
                  className={`font-mono-tech font-bold ${
                    projectedPct >= 50 ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {pct}% → {projectedPct}%
                </span>
              </div>
              <div className="relative mt-2 h-2 w-full overflow-hidden rounded-full bg-[#E5ECF3]">
                <div className="absolute top-0 bottom-0 left-1/2 w-[1px] bg-[#64788E]" />
                <div
                  className={`h-full rounded-full transition-all ${
                    projectedPct >= 50 ? 'bg-emerald-500' : 'bg-amber-400'
                  }`}
                  style={{ width: `${projectedPct}%` }}
                />
              </div>
              <div className="mt-2 text-[11px] text-[#64788E]">
                {projectedPct >= 50
                  ? 'Reaches ≥50% threshold — will unlock CypCut files automatically.'
                  : `Needs PKR ${Math.max(0, Math.ceil(total * 0.5) - projectedConfirmed).toLocaleString()} more after this payment to unlock CypCut.`}
              </div>
            </div>

            {selectedInvoice.payments.length > 0 && (
              <div className="mt-5 border-t border-[#EEF3F8] pt-4">
                <div className="mb-2 text-xs font-semibold text-[#112336]">Payment History</div>
                <div className="space-y-1.5 text-xs">
                  {selectedInvoice.payments.map((p) => (
                    <div key={p.id} className="flex justify-between text-[#546A80]">
                      <span>
                        {p.date} · {p.method} ({p.confirmationStatus})
                      </span>
                      <span className="font-mono-tech font-medium text-[#112336]">
                        PKR {p.amount.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // FULL PAGE 3: PRINTABLE A4 QUOTATION / INVOICE & CONFIRMATION RECEIPT
  // =========================================================================
  if (activePage === 'preview' && selectedInvoice) {
    const total = getInvoiceTotal(selectedInvoice);
    const confirmedPaid = getInvoiceConfirmedPaid(selectedInvoice);
    const balance = Math.max(0, total - confirmedPaid);
    const pct = getInvoiceConfirmedPct(selectedInvoice);
    const confirmedPayments = selectedInvoice.payments.filter(
      (p) => p.confirmationStatus === 'CONFIRMED'
    );

    return (
      <div className="space-y-5">
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-[#E5ECF3] pb-4">
          <button
            onClick={() => setActivePage('list')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-1.5 text-xs font-medium text-[#475D73] hover:border-[#79B3DB]"
          >
            <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
            {t('inv.back')}
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {canCreateOrRecord && (
              <button
                onClick={() => openEditPage(selectedInvoice)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-1.5 text-xs font-medium text-[#334B63] hover:border-[#79B3DB]"
              >
                <Pencil className="h-3.5 w-3.5" />
                {t('common.edit')}
              </button>
            )}
            {selectedInvoice.docType === 'Quotation' && canCreateOrRecord && (
              <button
                onClick={() => {
                  onConvertQuotation(selectedInvoice.id);
                  setActivePage('list');
                  setSubTab('invoices');
                }}
                className="rounded-lg border border-[#79B3DB] bg-[#EBF4FB] px-3 py-1.5 text-xs font-semibold text-[#1E4E79]"
              >
                {t('inv.convert')}
              </button>
            )}
            {selectedInvoice.docType === 'Invoice' && canCreateOrRecord && balance > 0 && (
              <button
                onClick={() => openPaymentPage(selectedInvoice)}
                className="rounded-lg border border-[#DCE5EE] bg-white px-3 py-1.5 text-xs font-semibold text-[#1E4E79] hover:border-[#79B3DB]"
              >
                {t('inv.recordPay')}
              </button>
            )}
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E6FA3] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E4E79]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Save PDF
            </button>
          </div>
        </div>

        <div className="print-only-area mx-auto max-w-3xl rounded-xl border border-[#DCE5EE] bg-white p-4 sm:p-8 lg:p-10">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5ECF3] pb-5">
            <div>
              <img
                src="/qaswa-logo.png"
                alt="Qaswa Fabrications"
                className="h-10 w-auto object-contain"
              />
              <div className="mt-2 text-xs text-[#64788E]">
                Plot 42-B, Industrial Fabrication Estate · info@qaswafabrications.com
              </div>
            </div>
            <div className="shrink-0 text-end">
              <div className="font-mono-tech text-xs font-bold uppercase tracking-wider text-[#8396A8]">
                {selectedInvoice.docType}
              </div>
              <div className="font-mono-tech whitespace-nowrap text-lg font-bold text-[#2E6FA3]">
                {selectedInvoice.invoiceNumber}
              </div>
              <div className="whitespace-nowrap text-xs text-[#64788E]">
                Issued {selectedInvoice.issueDate}
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-start justify-between gap-4 text-xs">
            <div>
              <div className="text-[#8396A8]">Client</div>
              <div className="mt-0.5 text-sm font-bold text-[#112336]">
                {selectedInvoice.clientCompany}
              </div>
              <div className="text-[#546A80]">{selectedInvoice.clientName}</div>
              {selectedInvoice.clientTaxId && (
                <div className="font-mono-tech mt-0.5 text-[11px] text-[#8396A8]">
                  {selectedInvoice.clientTaxId}
                </div>
              )}
            </div>
            <div className="text-end">
              {selectedInvoice.docType === 'Invoice' ? (
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-bold ${
                    balance === 0
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : pct >= 50
                      ? 'border-[#C5E0F3] bg-[#EBF4FB] text-[#1E4E79]'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  {balance === 0
                    ? 'PAID IN FULL'
                    : pct >= 50
                    ? `CLEARED FOR CNC (${pct}% CONFIRMED)`
                    : `AWAITING 50% DEPOSIT (${pct}%)`}
                </span>
              ) : (
                <span className="inline-flex rounded-md border border-[#E5ECF3] bg-[#FAFBFD] px-2.5 py-1 text-[11px] font-semibold text-[#546A80]">
                  RATE-BASED QUOTATION
                </span>
              )}
              <div className="mt-1.5 text-[11px] text-[#64788E]">
                50% Admin-confirmed deposit unlocks CNC cutting.
              </div>
            </div>
          </div>

          {/* Mobile Line Item Cards (hidden on sm+ and print) */}
          <div className="mt-5 space-y-2.5 sm:hidden print:hidden">
            {selectedInvoice.items.map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-[#EEF3F8] bg-[#FAFBFD] p-3 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-[#112336]">{item.description}</div>
                  <div className="font-mono-tech shrink-0 font-bold text-[#112336]">
                    PKR {(item.qty * item.unitPrice).toLocaleString()}
                  </div>
                </div>
                <div className="mt-1 text-[11px] text-[#546A80]">
                  {item.material} · <span className="font-mono-tech">{item.gauge}</span> · {item.process}
                </div>
                <div className="font-mono-tech mt-1 text-[11px] text-[#64788E]">
                  {item.qty} rft × PKR {item.unitPrice.toLocaleString()}/ft
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 hidden overflow-x-auto sm:block print:block">
            <table className="w-full min-w-[540px] text-start text-xs">
              <thead>
                <tr className="border-b border-[#E5ECF3] text-[#64788E]">
                  <th className="py-2.5 pe-3 font-medium">Description</th>
                  <th className="px-3 py-2.5 font-medium">Material &amp; Gauge</th>
                  <th className="px-3 py-2.5 font-medium">Work</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-end font-medium">Running Ft</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-end font-medium">Rate / ft</th>
                  <th className="whitespace-nowrap py-2.5 ps-3 text-end font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {selectedInvoice.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-3 pe-3 font-medium text-[#112336]">{item.description}</td>
                    <td className="px-3 py-3 text-[#546A80]">
                      {item.material} · <span className="font-mono-tech">{item.gauge}</span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-[#546A80]">{item.process}</td>
                    <td className="font-mono-tech whitespace-nowrap px-3 py-3 text-end">
                      {item.qty} rft
                    </td>
                    <td className="font-mono-tech whitespace-nowrap px-3 py-3 text-end">
                      {item.unitPrice.toLocaleString()}
                    </td>
                    <td className="font-mono-tech whitespace-nowrap py-3 ps-3 text-end font-semibold">
                      {(item.qty * item.unitPrice).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-6 flex justify-end">
            <div className="w-full space-y-1.5 text-xs sm:w-64">
              <div className="flex justify-between text-[#546A80]">
                <span>Subtotal</span>
                <span className="font-mono-tech">
                  PKR {getInvoiceSubtotal(selectedInvoice).toLocaleString()}
                </span>
              </div>
              {!!selectedInvoice.adjustmentAmount && selectedInvoice.adjustmentAmount !== 0 && (
                <div className="flex justify-between text-[#546A80]">
                  <span>
                    Adjustment
                    {selectedInvoice.adjustmentNote ? ` (${selectedInvoice.adjustmentNote})` : ''}
                  </span>
                  <span className="font-mono-tech">
                    {selectedInvoice.adjustmentAmount > 0 ? '+' : '−'}PKR{' '}
                    {Math.abs(selectedInvoice.adjustmentAmount).toLocaleString()}
                  </span>
                </div>
              )}
              {selectedInvoice.taxRatePct > 0 && (
                <div className="flex justify-between text-[#546A80]">
                  <span>GST ({selectedInvoice.taxRatePct}%)</span>
                  <span className="font-mono-tech">
                    PKR{' '}
                    {Math.round(
                      Math.max(
                        0,
                        getInvoiceSubtotal(selectedInvoice) +
                          (selectedInvoice.adjustmentAmount || 0)
                      ) *
                        (selectedInvoice.taxRatePct / 100)
                    ).toLocaleString()}
                  </span>
                </div>
              )}
              <div className="flex justify-between border-t border-[#E5ECF3] pt-2 text-sm font-bold text-[#112336]">
                <span>Total{selectedInvoice.taxRatePct === 0 ? ' (No GST)' : ''}</span>
                <span className="font-mono-tech">PKR {total.toLocaleString()}</span>
              </div>
              {selectedInvoice.docType === 'Invoice' && (
                <>
                  <div className="flex justify-between text-emerald-700">
                    <span>Confirmed Paid</span>
                    <span className="font-mono-tech">PKR {confirmedPaid.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between border-t border-[#E5ECF3] pt-1.5 font-bold text-[#2E6FA3]">
                    <span>Balance</span>
                    <span className="font-mono-tech">PKR {balance.toLocaleString()}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Confirmed Payment Receipt Section on Printable Invoice */}
          {selectedInvoice.docType === 'Invoice' && confirmedPayments.length > 0 && (
            <div className="mt-8 border-t border-[#E5ECF3] pt-5">
              <div className="mb-2.5 text-xs font-semibold text-[#112336]">
                Verified Payment Receipts
              </div>
              {/* Mobile Verified Receipts */}
              <div className="space-y-2 sm:hidden print:hidden">
                {confirmedPayments.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-lg border border-[#EEF3F8] bg-[#FAFBFD] p-3 text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tech text-[#546A80]">{p.date}</span>
                      <span className="font-mono-tech font-bold text-[#112336]">
                        PKR {p.amount.toLocaleString()}
                      </span>
                    </div>
                    <div className="mt-1 font-medium text-[#112336]">
                      {p.method} · <span className="font-mono-tech">{p.reference}</span>
                    </div>
                    <div className="mt-0.5 text-emerald-700">
                      Verified by {p.confirmedBy || 'Admin'} ({p.confirmedAt || p.date})
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden overflow-x-auto sm:block print:block">
                <table className="w-full min-w-[440px] text-start text-[11px]">
                <thead>
                  <tr className="border-b border-[#EEF3F8] text-[#64788E]">
                    <th className="py-2 font-medium">Date</th>
                    <th className="py-2 font-medium">Method &amp; Ref</th>
                    <th className="py-2 font-medium">Verified By</th>
                    <th className="py-2 text-end font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {confirmedPayments.map((p) => (
                    <tr key={p.id}>
                      <td className="font-mono-tech py-2 text-[#546A80]">{p.date}</td>
                      <td className="py-2 text-[#112336]">
                        {p.method} · <span className="font-mono-tech">{p.reference}</span>
                      </td>
                      <td className="py-2 text-emerald-700">
                        {p.confirmedBy || 'Admin'} ({p.confirmedAt || p.date})
                      </td>
                      <td className="font-mono-tech py-2 text-end font-semibold text-[#112336]">
                        PKR {p.amount.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // DEFAULT LIST VIEW (4 CLEAN TABS: Quotations | Invoices | Bill Confirmations | Basic Rate Setup)
  // =========================================================================
  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-[#112336] sm:text-xl">
            {t('inv.title')}
          </h1>
          <p className="mt-0.5 text-xs text-[#64788E]">{t('inv.sub')}</p>
        </div>

        {canCreateOrRecord && subTab !== 'rates' && (
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
            <button
              onClick={() => openCreatePage('Quotation')}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-2.5 text-xs font-semibold text-[#1E4E79] transition hover:border-[#79B3DB] sm:px-3.5 sm:py-2"
            >
              <Plus className="h-3.5 w-3.5" />
              {t('inv.newQuote')}
            </button>
            <button
              onClick={() => openCreatePage('Invoice')}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2E6FA3] px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-[#1E4E79] sm:px-3.5 sm:py-2"
            >
              <Plus className="h-3.5 w-3.5" />
              {isOffline ? 'Offline Invoice' : t('inv.newInvoice')}
            </button>
          </div>
        )}
      </div>

      {/* 4 Clean Sub-Tabs (Horizontally scrollable on mobile) */}
      <div className="no-scrollbar -mx-3.5 flex items-center gap-1 overflow-x-auto border-b border-[#E5ECF3] px-3.5 sm:mx-0 sm:px-0">
        <button
          onClick={() => {
            setSubTab('quotations');
            setSearchQuery('');
          }}
          className={`shrink-0 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-xs font-semibold transition sm:px-4 ${
            subTab === 'quotations'
              ? 'border-[#2E6FA3] text-[#1E4E79]'
              : 'border-transparent text-[#64788E] hover:text-[#112336]'
          }`}
        >
          {t('inv.tabQuotes')} ({quotations.length})
        </button>

        <button
          onClick={() => {
            setSubTab('invoices');
            setSearchQuery('');
          }}
          className={`shrink-0 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-xs font-semibold transition sm:px-4 ${
            subTab === 'invoices'
              ? 'border-[#2E6FA3] text-[#1E4E79]'
              : 'border-transparent text-[#64788E] hover:text-[#112336]'
          }`}
        >
          {t('inv.tabInvoices')} ({billedInvoices.length})
        </button>

        <button
          onClick={() => {
            setSubTab('confirmations');
            setSearchQuery('');
          }}
          className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-xs font-semibold transition sm:px-4 ${
            subTab === 'confirmations'
              ? 'border-[#2E6FA3] text-[#1E4E79]'
              : 'border-transparent text-[#64788E] hover:text-[#112336]'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          {t('inv.tabConfirm')}
          {pendingConfirmations.length > 0 && (
            <span className="font-mono-tech rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
              {pendingConfirmations.length}
            </span>
          )}
        </button>

        <button
          onClick={() => {
            setSubTab('rates');
            setSearchQuery('');
          }}
          className={`shrink-0 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-xs font-semibold transition sm:px-4 ${
            subTab === 'rates'
              ? 'border-[#2E6FA3] text-[#1E4E79]'
              : 'border-transparent text-[#64788E] hover:text-[#112336]'
          }`}
        >
          {t('inv.tabRates')} ({basicRates.length})
        </button>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: QUOTATIONS                                                    */}
      {/* =================================================================== */}
      {subTab === 'quotations' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-64">
              <Search className="absolute top-2.5 start-3 h-3.5 w-3.5 text-[#94A4B5]" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search quotations or client..."
                className="w-full rounded-lg border border-[#E5ECF3] bg-white py-1.5 pe-3 ps-8 text-xs focus:border-[#79B3DB] focus:outline-none"
              />
            </div>
            <div className="text-xs text-[#64788E]">
              {filteredQuotations.length} quotation{filteredQuotations.length === 1 ? '' : 's'} ready for client approval
            </div>
          </div>

          {/* Mobile Quotation Cards */}
          <div className="space-y-3 md:hidden">
            {filteredQuotations.length === 0 ? (
              <div className="rounded-xl border border-[#E5ECF3] bg-white px-4 py-8 text-center text-xs text-[#8396A8]">
                No quotations found. Click <strong>New Quotation</strong> to create a rate-based quote.
              </div>
            ) : (
              filteredQuotations.map((inv) => {
                const total = getInvoiceTotal(inv);
                const totalRft = inv.items.reduce((s, item) => s + item.qty, 0);
                return (
                  <div
                    key={inv.id}
                    className="rounded-xl border border-[#E5ECF3] bg-white p-4 text-xs shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono-tech text-sm font-semibold text-[#2E6FA3]">
                          {inv.invoiceNumber}
                        </div>
                        <div className="text-[11px] text-[#8396A8]">{inv.issueDate}</div>
                      </div>
                      <div className="text-end">
                        <div className="font-mono-tech text-sm font-bold text-[#112336]">
                          PKR {total.toLocaleString()}
                        </div>
                        <div className="font-mono-tech text-[10px] text-[#8396A8]">
                          50% = PKR {Math.ceil(total * 0.5).toLocaleString()}
                        </div>
                      </div>
                    </div>

                    <div className="mt-2.5">
                      <div className="font-semibold text-[#112336]">{inv.clientCompany}</div>
                      <div className="mt-0.5 text-[11px] text-[#64788E]">
                        {inv.items.length} item{inv.items.length > 1 ? 's' : ''} ·{' '}
                        {inv.items[0]?.material} ·{' '}
                        <span className="font-mono-tech">{totalRft} rft</span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-[#8396A8]">
                        <span>{inv.taxRatePct > 0 ? `GST ${inv.taxRatePct}%` : 'No GST'}</span>
                        {inv.adjustmentAmount ? (
                          <span className="font-mono-tech">
                            · {inv.adjustmentAmount > 0 ? '+' : '−'}PKR{' '}
                            {Math.abs(inv.adjustmentAmount).toLocaleString()}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#F1F5F9] pt-3">
                      {canCreateOrRecord && (
                        <>
                          <button
                            onClick={() => onConvertQuotation(inv.id)}
                            className="flex-1 rounded-lg border border-[#79B3DB] bg-[#EBF4FB] px-3 py-2 text-center font-semibold text-[#1E4E79] active:bg-[#DCECF8]"
                          >
                            {t('inv.convert')}
                          </button>
                          <button
                            onClick={() => openEditPage(inv)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#DCE5EE] bg-white px-3 py-2 font-medium text-[#475D73]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            {t('common.edit')}
                          </button>
                        </>
                      )}
                      <button
                        onClick={() => openPreviewPage(inv)}
                        title="View / Print PDF"
                        className="rounded-lg border border-[#DCE5EE] bg-white p-2 text-[#546A80]"
                      >
                        <Printer className="h-4 w-4" />
                      </button>
                      {isAdmin &&
                        (confirmDeleteDocId === inv.id ? (
                          <>
                            <button
                              onClick={() => {
                                onDeleteInvoice(inv.id);
                                setConfirmDeleteDocId(null);
                              }}
                              className="rounded-lg bg-rose-600 px-3 py-2 font-semibold text-white"
                            >
                              {t('common.confirmDelete')}
                            </button>
                            <button
                              onClick={() => setConfirmDeleteDocId(null)}
                              className="rounded-lg border border-[#DCE5EE] px-2.5 py-2 text-[#64788E]"
                            >
                              {t('inv.cancel')}
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => setConfirmDeleteDocId(inv.id)}
                            title="Delete quotation"
                            className="rounded-lg border border-[#DCE5EE] bg-white p-2 text-rose-700"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden overflow-x-auto rounded-xl border border-[#E5ECF3] bg-white md:block">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="border-b border-[#EEF3F8] text-[#64788E]">
                  <th className="px-5 py-3 font-medium">Quotation</th>
                  <th className="px-5 py-3 font-medium">Client &amp; Work (rft)</th>
                  <th className="px-5 py-3 font-medium">Adjustment / GST</th>
                  <th className="px-5 py-3 text-end font-medium">Total</th>
                  <th className="px-5 py-3 text-end font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {filteredQuotations.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-xs text-[#8396A8]">
                      No quotations found. Click <strong>New Quotation</strong> to create a rate-based quote.
                    </td>
                  </tr>
                ) : (
                  filteredQuotations.map((inv) => {
                    const total = getInvoiceTotal(inv);
                    const totalRft = inv.items.reduce((s, item) => s + item.qty, 0);
                    return (
                      <tr key={inv.id} className="hover:bg-[#FAFBFD]">
                        <td className="px-5 py-4">
                          <div className="font-mono-tech font-semibold text-[#2E6FA3]">
                            {inv.invoiceNumber}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#8396A8]">{inv.issueDate}</div>
                        </td>
                        <td className="px-5 py-4">
                          <div className="font-semibold text-[#112336]">{inv.clientCompany}</div>
                          <div className="mt-0.5 text-[11px] text-[#64788E]">
                            {inv.items.length} item{inv.items.length > 1 ? 's' : ''} ·{' '}
                            {inv.items[0]?.material} ·{' '}
                            <span className="font-mono-tech">{totalRft} rft</span>
                          </div>
                        </td>
                        <td className="px-5 py-4 text-[11px] text-[#64788E]">
                          {inv.adjustmentAmount ? (
                            <div className="font-mono-tech">
                              {inv.adjustmentAmount > 0 ? '+' : '−'}PKR{' '}
                              {Math.abs(inv.adjustmentAmount).toLocaleString()}
                              {inv.adjustmentNote ? ` (${inv.adjustmentNote})` : ''}
                            </div>
                          ) : (
                            <span>No adjustment</span>
                          )}
                          <div className="mt-0.5 text-[#8396A8]">
                            {inv.taxRatePct > 0 ? `GST ${inv.taxRatePct}%` : 'No GST'}
                          </div>
                        </td>
                        <td className="px-5 py-4 text-end">
                          <div className="font-mono-tech font-semibold text-[#112336]">
                            PKR {total.toLocaleString()}
                          </div>
                          <div className="font-mono-tech mt-0.5 text-[10px] text-[#8396A8]">
                            50% = PKR {Math.ceil(total * 0.5).toLocaleString()}
                          </div>
                        </td>
                        <td className="px-5 py-4 text-end">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {canCreateOrRecord && (
                              <>
                                <button
                                  onClick={() => onConvertQuotation(inv.id)}
                                  className="rounded-lg border border-[#79B3DB] bg-[#EBF4FB] px-2.5 py-1 font-semibold text-[#1E4E79] hover:bg-[#DCECF8]"
                                >
                                  {t('inv.convert')}
                                </button>
                                <button
                                  onClick={() => openEditPage(inv)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCE5EE] bg-white px-2.5 py-1 font-medium text-[#475D73] hover:border-[#79B3DB]"
                                >
                                  <Pencil className="h-3 w-3" />
                                  {t('common.edit')}
                                </button>
                              </>
                            )}
                            <button
                              onClick={() => openPreviewPage(inv)}
                              title="View / Print PDF"
                              className="rounded-lg border border-[#DCE5EE] bg-white p-1.5 text-[#546A80] hover:border-[#79B3DB] hover:text-[#2E6FA3]"
                            >
                              <Printer className="h-3.5 w-3.5" />
                            </button>
                            {isAdmin &&
                              (confirmDeleteDocId === inv.id ? (
                                <>
                                  <button
                                    onClick={() => {
                                      onDeleteInvoice(inv.id);
                                      setConfirmDeleteDocId(null);
                                    }}
                                    className="rounded-lg bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-700"
                                  >
                                    {t('common.confirmDelete')}
                                  </button>
                                  <button
                                    onClick={() => setConfirmDeleteDocId(null)}
                                    className="rounded-lg border border-[#DCE5EE] px-2 py-1 text-[#64788E]"
                                  >
                                    {t('inv.cancel')}
                                  </button>
                                </>
                              ) : (
                                <button
                                  onClick={() => setConfirmDeleteDocId(inv.id)}
                                  title="Delete quotation"
                                  className="rounded-lg border border-[#DCE5EE] bg-white p-1.5 text-rose-700 hover:border-rose-300 hover:bg-rose-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: INVOICES (WITH 50% GATE PROGRESS & FILTER PILLS)              */}
      {/* =================================================================== */}
      {subTab === 'invoices' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="no-scrollbar flex gap-1 overflow-x-auto pb-0.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'hold', label: 'Awaiting 50%' },
                  { id: 'unlocked', label: 'Unlocked (≥50%)' },
                  { id: 'paid', label: 'Paid in Full' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  onClick={() => setInvoiceStatusFilter(f.id)}
                  className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    invoiceStatusFilter === f.id
                      ? 'bg-[#EBF4FB] font-semibold text-[#1E4E79]'
                      : 'text-[#64788E] hover:text-[#112336]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-60">
              <Search className="absolute top-2.5 start-3 h-3.5 w-3.5 text-[#94A4B5]" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search invoices or client..."
                className="w-full rounded-lg border border-[#E5ECF3] bg-white py-2 pe-3 ps-8 text-xs focus:border-[#79B3DB] focus:outline-none sm:py-1.5"
              />
            </div>
          </div>

          {/* Mobile Invoice Cards */}
          <div className="space-y-3 md:hidden">
            {filteredInvoices.length === 0 ? (
              <div className="rounded-xl border border-[#E5ECF3] bg-white px-4 py-8 text-center text-xs text-[#8396A8]">
                No invoices match the current filter.
              </div>
            ) : (
              filteredInvoices.map((inv) => {
                const total = getInvoiceTotal(inv);
                const confirmed = getInvoiceConfirmedPaid(inv);
                const pct = getInvoiceConfirmedPct(inv);
                const balance = Math.max(0, total - confirmed);
                const totalRft = inv.items.reduce((s, item) => s + item.qty, 0);
                const pendingCount = inv.payments.filter(
                  (p) => p.confirmationStatus === 'PENDING'
                ).length;
                const canDeleteInv = isAdmin && confirmed === 0;

                return (
                  <div
                    key={inv.id}
                    className="rounded-xl border border-[#E5ECF3] bg-white p-4 text-xs shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono-tech text-sm font-semibold text-[#2E6FA3]">
                          {inv.invoiceNumber}
                        </div>
                        <div className="text-[11px] text-[#8396A8]">{inv.issueDate}</div>
                        {inv.pendingSync && (
                          <div className="mt-0.5 font-mono-tech text-[10px] font-semibold text-amber-700">
                            Offline queued
                          </div>
                        )}
                      </div>
                      <div className="text-end">
                        <div className="font-mono-tech text-sm font-bold text-[#112336]">
                          PKR {total.toLocaleString()}
                        </div>
                        <div className="font-mono-tech text-[11px] text-[#8396A8]">
                          {balance === 0 ? 'Paid' : `Due PKR ${balance.toLocaleString()}`}
                        </div>
                      </div>
                    </div>

                    <div className="mt-2.5">
                      <div className="font-semibold text-[#112336]">{inv.clientCompany}</div>
                      <div className="mt-0.5 text-[11px] text-[#64788E]">
                        {inv.items[0]?.material} · {inv.items[0]?.gauge} ·{' '}
                        <span className="font-mono-tech">{totalRft} rft</span>
                      </div>
                    </div>

                    <div className="mt-3">
                      <div className="flex items-center gap-2.5">
                        <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-[#EEF3F8]">
                          <div className="absolute top-0 bottom-0 left-1/2 w-[1px] bg-[#94A4B5]" />
                          <div
                            className={`h-full rounded-full ${
                              balance === 0
                                ? 'bg-emerald-500'
                                : pct >= 50
                                ? 'bg-[#4F94C4]'
                                : 'bg-amber-400'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span
                          className={`font-mono-tech text-[11px] font-semibold ${
                            pct >= 50 ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {pct}%
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="text-[#8396A8]">
                          {balance === 0
                            ? 'Paid in full'
                            : pct >= 50
                            ? 'CypCut unlocked'
                            : 'On hold (<50%)'}
                        </span>
                        {pendingCount > 0 && (
                          <button
                            onClick={() => setSubTab('confirmations')}
                            className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 font-medium text-amber-800"
                          >
                            <Clock className="h-3 w-3" />
                            {pendingCount} awaiting confirm
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#F1F5F9] pt-3">
                      {canCreateOrRecord && balance > 0 && (
                        <button
                          onClick={() => openPaymentPage(inv)}
                          className="flex-1 rounded-lg border border-[#DCE5EE] bg-[#FAFBFD] px-3 py-2 text-center font-semibold text-[#1E4E79] active:bg-[#EBF4FB]"
                        >
                          {t('inv.recordPay')}
                        </button>
                      )}
                      {canCreateOrRecord && (
                        <button
                          onClick={() => openEditPage(inv)}
                          title="Edit invoice"
                          className="rounded-lg border border-[#DCE5EE] bg-white p-2 text-[#546A80]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        onClick={() => openPreviewPage(inv)}
                        title="View / Print PDF"
                        className="rounded-lg border border-[#DCE5EE] bg-white p-2 text-[#546A80]"
                      >
                        <Printer className="h-4 w-4" />
                      </button>
                      {canDeleteInv &&
                        (confirmDeleteDocId === inv.id ? (
                          <>
                            <button
                              onClick={() => {
                                onDeleteInvoice(inv.id);
                                setConfirmDeleteDocId(null);
                              }}
                              className="rounded-lg bg-rose-600 px-3 py-2 font-semibold text-white"
                            >
                              {t('common.confirmDelete')}
                            </button>
                            <button
                              onClick={() => setConfirmDeleteDocId(null)}
                              className="rounded-lg border border-[#DCE5EE] px-2.5 py-2 text-[#64788E]"
                            >
                              {t('inv.cancel')}
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => setConfirmDeleteDocId(inv.id)}
                            title="Delete unpaid invoice"
                            className="rounded-lg border border-[#DCE5EE] bg-white p-2 text-rose-700"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden overflow-x-auto rounded-xl border border-[#E5ECF3] bg-white md:block">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="border-b border-[#EEF3F8] text-[#64788E]">
                  <th className="px-5 py-3 font-medium">Invoice</th>
                  <th className="px-5 py-3 font-medium">Client &amp; Work (rft)</th>
                  <th className="px-5 py-3 text-end font-medium">Total &amp; Due</th>
                  <th className="px-5 py-3 font-medium">50% Gate Status</th>
                  <th className="px-5 py-3 text-end font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-xs text-[#8396A8]">
                      No invoices match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((inv) => {
                    const total = getInvoiceTotal(inv);
                    const confirmed = getInvoiceConfirmedPaid(inv);
                    const pct = getInvoiceConfirmedPct(inv);
                    const balance = Math.max(0, total - confirmed);
                    const totalRft = inv.items.reduce((s, item) => s + item.qty, 0);
                    const pendingCount = inv.payments.filter(
                      (p) => p.confirmationStatus === 'PENDING'
                    ).length;
                    const canDeleteInv = isAdmin && confirmed === 0;

                    return (
                      <tr key={inv.id} className="align-middle hover:bg-[#FAFBFD]">
                        <td className="px-5 py-4">
                          <div className="font-mono-tech font-semibold text-[#2E6FA3]">
                            {inv.invoiceNumber}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#8396A8]">{inv.issueDate}</div>
                          {inv.pendingSync && (
                            <div className="mt-1 font-mono-tech text-[10px] font-semibold text-amber-700">
                              Offline queued
                            </div>
                          )}
                        </td>

                        <td className="px-5 py-4">
                          <div className="font-semibold text-[#112336]">{inv.clientCompany}</div>
                          <div className="mt-0.5 text-[11px] text-[#64788E]">
                            {inv.items[0]?.material} · {inv.items[0]?.gauge} ·{' '}
                            <span className="font-mono-tech">{totalRft} rft</span>
                          </div>
                        </td>

                        <td className="px-5 py-4 text-end">
                          <div className="font-mono-tech font-semibold text-[#112336]">
                            PKR {total.toLocaleString()}
                          </div>
                          <div className="font-mono-tech mt-0.5 text-[11px] text-[#8396A8]">
                            {balance === 0 ? 'Paid' : `Due PKR ${balance.toLocaleString()}`}
                          </div>
                        </td>

                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2.5">
                            <div className="relative h-1.5 w-20 overflow-hidden rounded-full bg-[#EEF3F8]">
                              <div className="absolute top-0 bottom-0 left-1/2 w-[1px] bg-[#94A4B5]" />
                              <div
                                className={`h-full rounded-full ${
                                  balance === 0
                                    ? 'bg-emerald-500'
                                    : pct >= 50
                                    ? 'bg-[#4F94C4]'
                                    : 'bg-amber-400'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span
                              className={`font-mono-tech text-[11px] font-semibold ${
                                pct >= 50 ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {pct}%
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                            <span className="text-[#8396A8]">
                              {balance === 0
                                ? 'Paid in full'
                                : pct >= 50
                                ? 'CypCut unlocked'
                                : 'On hold (<50%)'}
                            </span>
                            {pendingCount > 0 && (
                              <button
                                onClick={() => setSubTab('confirmations')}
                                className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 font-medium text-amber-800 hover:bg-amber-100"
                              >
                                <Clock className="h-3 w-3" />
                                {pendingCount} awaiting confirm
                              </button>
                            )}
                          </div>
                        </td>

                        <td className="px-5 py-4 text-end">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {canCreateOrRecord && balance > 0 && (
                              <button
                                onClick={() => openPaymentPage(inv)}
                                className="rounded-lg border border-[#DCE5EE] bg-white px-2.5 py-1 font-semibold text-[#1E4E79] hover:border-[#79B3DB]"
                              >
                                {t('inv.recordPay')}
                              </button>
                            )}
                            {canCreateOrRecord && (
                              <button
                                onClick={() => openEditPage(inv)}
                                title="Edit invoice"
                                className="rounded-lg border border-[#DCE5EE] bg-white p-1.5 text-[#546A80] hover:border-[#79B3DB] hover:text-[#112336]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              onClick={() => openPreviewPage(inv)}
                              title="View / Print PDF"
                              className="rounded-lg border border-[#DCE5EE] bg-white p-1.5 text-[#546A80] hover:border-[#79B3DB] hover:text-[#2E6FA3]"
                            >
                              <Printer className="h-3.5 w-3.5" />
                            </button>
                            {canDeleteInv &&
                              (confirmDeleteDocId === inv.id ? (
                                <>
                                  <button
                                    onClick={() => {
                                      onDeleteInvoice(inv.id);
                                      setConfirmDeleteDocId(null);
                                    }}
                                    className="rounded-lg bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-700"
                                  >
                                    {t('common.confirmDelete')}
                                  </button>
                                  <button
                                    onClick={() => setConfirmDeleteDocId(null)}
                                    className="rounded-lg border border-[#DCE5EE] px-2 py-1 text-[#64788E]"
                                  >
                                    {t('inv.cancel')}
                                  </button>
                                </>
                              ) : (
                                <button
                                  onClick={() => setConfirmDeleteDocId(inv.id)}
                                  title="Delete unpaid invoice"
                                  className="rounded-lg border border-[#DCE5EE] bg-white p-1.5 text-rose-700 hover:border-rose-300 hover:bg-rose-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: BILL CONFIRMATIONS (DEDICATED ADMIN VERIFICATION WORKFLOW)    */}
      {/* =================================================================== */}
      {subTab === 'confirmations' && (
        <div className="space-y-6">
          {/* 3 Clean Summary Tiles */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
            <div className="rounded-xl border border-[#E5ECF3] bg-white p-3.5 sm:p-4">
              <div className="text-[11px] font-medium text-[#64788E] sm:text-xs">
                {t('inv.pendingConfirm')}
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="font-mono-tech text-lg font-bold text-amber-700 sm:text-xl">
                  {pendingConfirmations.length}
                </span>
                <span className="font-mono-tech text-[11px] text-[#64788E] sm:text-xs">
                  PKR {pendingAmountSum.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-[#E5ECF3] bg-white p-3.5 sm:p-4">
              <div className="text-[11px] font-medium text-[#64788E] sm:text-xs">
                Admin-Confirmed Receipts
              </div>
              <div className="font-mono-tech mt-1 text-base font-bold text-emerald-700 sm:text-xl">
                PKR {confirmedAmountSum.toLocaleString()}
              </div>
            </div>

            <div className="col-span-2 rounded-xl border border-[#E5ECF3] bg-white p-3.5 sm:col-span-1 sm:p-4">
              <div className="text-[11px] font-medium text-[#64788E] sm:text-xs">
                Bills On Hold (&lt;50%)
              </div>
              <div className="font-mono-tech mt-1 text-lg font-bold text-[#112336] sm:text-xl">
                {onHoldInvoiceCount}
              </div>
            </div>
          </div>

          {/* Pending Bill Confirmations Queue */}
          <div className="rounded-xl border border-[#E5ECF3] bg-white">
            <div className="flex items-center justify-between border-b border-[#EEF3F8] px-4 py-3 sm:px-5 sm:py-3.5">
              <div>
                <h2 className="text-sm font-semibold text-[#112336]">
                  Pending Bill Confirmations ({pendingConfirmations.length})
                </h2>
                <p className="text-[11px] text-[#64788E]">
                  Verify received cash, bank slips, or cheques. Confirming ≥50% automatically releases cutting files to CypCut.
                </p>
              </div>
            </div>

            {pendingConfirmations.length === 0 ? (
              <div className="flex items-center gap-2.5 px-4 py-8 text-xs text-[#64788E] sm:px-5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                All recorded payments have been verified — no bills awaiting confirmation.
              </div>
            ) : (
              <>
                {/* Mobile Pending Confirmation Cards */}
                <div className="divide-y divide-[#F1F5F9] md:hidden">
                  {pendingConfirmations.map(({ invoice, payment, invoiceTotal, currentConfirmed, currentPct }) => {
                    const nextPct =
                      invoiceTotal > 0
                        ? Math.min(100, Math.round(((currentConfirmed + payment.amount) / invoiceTotal) * 100))
                        : 0;
                    const unlocksGate = currentPct < 50 && nextPct >= 50;

                    return (
                      <div key={payment.id} className="space-y-2.5 p-4 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-mono-tech text-sm font-semibold text-[#2E6FA3]">
                              {invoice.invoiceNumber}
                            </div>
                            <div className="font-medium text-[#112336]">{invoice.clientCompany}</div>
                            <div className="font-mono-tech text-[11px] text-[#8396A8]">
                              Bill PKR {invoiceTotal.toLocaleString()}
                            </div>
                          </div>
                          <div className="text-end">
                            <div className="font-mono-tech text-sm font-bold text-[#112336]">
                              PKR {payment.amount.toLocaleString()}
                            </div>
                            <div
                              className={`font-mono-tech text-[11px] font-semibold ${
                                unlocksGate
                                  ? 'text-emerald-700'
                                  : nextPct >= 50
                                  ? 'text-[#2E6FA3]'
                                  : 'text-amber-700'
                              }`}
                            >
                              {currentPct}% → {nextPct}%
                            </div>
                          </div>
                        </div>

                        <div className="rounded-lg bg-[#FAFBFD] px-3 py-2 text-[11px] text-[#546A80]">
                          <div>
                            {payment.method} ·{' '}
                            <span className="font-mono-tech font-medium text-[#2E6FA3]">
                              {payment.reference}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[#8396A8]">
                            {payment.date} · Logged by {payment.recordedBy}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            onClick={() => openPreviewPage(invoice)}
                            title="Inspect bill"
                            className="rounded-lg border border-[#DCE5EE] bg-white p-2 text-[#546A80]"
                          >
                            <FileText className="h-4 w-4" />
                          </button>
                          {isAdmin ? (
                            <>
                              <button
                                onClick={() => onConfirmPayment(invoice.id, payment.id)}
                                className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white active:bg-emerald-700"
                              >
                                <Check className="h-3.5 w-3.5" />
                                {t('inv.confirmBill')}
                              </button>
                              {confirmReversePayId === payment.id ? (
                                <>
                                  <button
                                    onClick={() => {
                                      onReversePayment(invoice.id, payment.id);
                                      setConfirmReversePayId(null);
                                    }}
                                    className="rounded-lg bg-rose-600 px-2.5 py-2 font-semibold text-white"
                                  >
                                    Confirm Reject
                                  </button>
                                  <button
                                    onClick={() => setConfirmReversePayId(null)}
                                    className="rounded-lg border border-[#DCE5EE] px-2.5 py-2 text-[#64788E]"
                                  >
                                    {t('inv.cancel')}
                                  </button>
                                </>
                              ) : (
                                <button
                                  onClick={() => setConfirmReversePayId(payment.id)}
                                  className="rounded-lg border border-[#DCE5EE] bg-white px-3 py-2 font-medium text-rose-700"
                                >
                                  {t('inv.reject')}
                                </button>
                              )}
                            </>
                          ) : (
                            <span className="rounded-md bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800">
                              Awaiting Admin
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-start text-xs">
                <thead>
                  <tr className="border-b border-[#EEF3F8] text-[#64788E]">
                    <th className="px-5 py-3 font-medium">Bill &amp; Client</th>
                    <th className="px-5 py-3 font-medium">Slip &amp; Recorded By</th>
                    <th className="px-5 py-3 text-end font-medium">Deposit Amount</th>
                    <th className="px-5 py-3 font-medium">50% Gate Impact</th>
                    <th className="px-5 py-3 text-end font-medium">Admin Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {pendingConfirmations.map(({ invoice, payment, invoiceTotal, currentConfirmed, currentPct }) => {
                    const nextPct =
                      invoiceTotal > 0
                        ? Math.min(100, Math.round(((currentConfirmed + payment.amount) / invoiceTotal) * 100))
                        : 0;
                    const unlocksGate = currentPct < 50 && nextPct >= 50;

                    return (
                      <tr key={payment.id} className="hover:bg-[#FAFBFD]">
                        <td className="px-5 py-4">
                          <div className="font-mono-tech font-semibold text-[#2E6FA3]">
                            {invoice.invoiceNumber}
                          </div>
                          <div className="mt-0.5 font-medium text-[#112336]">
                            {invoice.clientCompany}
                          </div>
                          <div className="font-mono-tech mt-0.5 text-[11px] text-[#8396A8]">
                            Bill PKR {invoiceTotal.toLocaleString()}
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          <div className="font-medium text-[#112336]">
                            {payment.method} ·{' '}
                            <span className="font-mono-tech text-[#2E6FA3]">{payment.reference}</span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#8396A8]">
                            {payment.date} · Logged by {payment.recordedBy}
                          </div>
                        </td>
                        <td className="font-mono-tech px-5 py-4 text-end text-sm font-bold text-[#112336]">
                          PKR {payment.amount.toLocaleString()}
                        </td>
                        <td className="px-5 py-4">
                          <div className="font-mono-tech text-[11px] font-semibold text-[#112336]">
                            {currentPct}% → {nextPct}%
                          </div>
                          <div
                            className={`mt-0.5 text-[11px] font-medium ${
                              unlocksGate
                                ? 'text-emerald-700'
                                : nextPct >= 50
                                ? 'text-[#2E6FA3]'
                                : 'text-amber-700'
                            }`}
                          >
                            {unlocksGate
                              ? 'Unlocks CypCut immediately'
                              : nextPct >= 50
                              ? 'Already unlocked'
                              : 'Remains below 50% gate'}
                          </div>
                        </td>
                        <td className="px-5 py-4 text-end">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              onClick={() => openPreviewPage(invoice)}
                              title="Inspect bill"
                              className="rounded-lg border border-[#DCE5EE] bg-white p-1.5 text-[#546A80] hover:border-[#79B3DB]"
                            >
                              <FileText className="h-3.5 w-3.5" />
                            </button>
                            {isAdmin ? (
                              <>
                                <button
                                  onClick={() => onConfirmPayment(invoice.id, payment.id)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  {t('inv.confirmBill')}
                                </button>
                                {confirmReversePayId === payment.id ? (
                                  <>
                                    <button
                                      onClick={() => {
                                        onReversePayment(invoice.id, payment.id);
                                        setConfirmReversePayId(null);
                                      }}
                                      className="rounded-lg bg-rose-600 px-2.5 py-1.5 font-semibold text-white hover:bg-rose-700"
                                    >
                                      Confirm Reject
                                    </button>
                                    <button
                                      onClick={() => setConfirmReversePayId(null)}
                                      className="rounded-lg border border-[#DCE5EE] px-2 py-1.5 text-[#64788E]"
                                    >
                                      {t('inv.cancel')}
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    onClick={() => setConfirmReversePayId(payment.id)}
                                    className="rounded-lg border border-[#DCE5EE] bg-white px-2.5 py-1.5 font-medium text-rose-700 hover:border-rose-300 hover:bg-rose-50"
                                  >
                                    {t('inv.reject')}
                                  </button>
                                )}
                              </>
                            ) : (
                              <span className="rounded-md bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800">
                                Awaiting Admin
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
                </div>
              </>
            )}
          </div>

          {/* Confirmed & Reversed Payment Ledger */}
          <div className="rounded-xl border border-[#E5ECF3] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF3F8] px-4 py-3 sm:px-5 sm:py-3.5">
              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                <h2 className="text-sm font-semibold text-[#112336]">
                  Confirmation Ledger ({settledPayments.length})
                </h2>
                <div className="flex gap-1">
                  {(['all', 'CONFIRMED', 'REVERSED'] as const).map((lf) => (
                    <button
                      key={lf}
                      onClick={() => setLedgerFilter(lf)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                        ledgerFilter === lf
                          ? 'bg-[#EBF4FB] font-semibold text-[#1E4E79]'
                          : 'text-[#64788E] hover:text-[#112336]'
                      }`}
                    >
                      {lf === 'all' ? 'All' : lf === 'CONFIRMED' ? 'Confirmed' : 'Reversed'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="relative w-full sm:w-56">
                <Search className="absolute top-2.5 start-2.5 h-3.5 w-3.5 text-[#94A4B5] sm:top-2" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search slip or bill #..."
                  className="w-full rounded-lg border border-[#E5ECF3] bg-[#FAFBFD] py-1.5 pe-3 ps-8 text-xs focus:border-[#79B3DB] focus:outline-none sm:py-1"
                />
              </div>
            </div>

            {/* Mobile Ledger Cards */}
            <div className="divide-y divide-[#F1F5F9] md:hidden">
              {settledPayments.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-[#8396A8]">
                  No confirmed or reversed receipts match your filter.
                </div>
              ) : (
                settledPayments.map(({ invoice, payment }) => (
                  <div key={payment.id} className="space-y-1.5 p-4 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono-tech font-semibold text-[#2E6FA3]">
                          {invoice.invoiceNumber}
                        </span>
                        <span className="ms-1.5 font-medium text-[#112336]">
                          {invoice.clientCompany}
                        </span>
                      </div>
                      <div
                        className={`font-mono-tech shrink-0 font-semibold ${
                          payment.confirmationStatus === 'REVERSED'
                            ? 'text-rose-600 line-through'
                            : 'text-[#112336]'
                        }`}
                      >
                        PKR {payment.amount.toLocaleString()}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64788E]">
                      <span>
                        {payment.date} · {payment.method} ·{' '}
                        <span className="font-mono-tech">{payment.reference}</span>
                      </span>
                      {payment.confirmationStatus === 'CONFIRMED' ? (
                        <span className="font-semibold text-emerald-700">Confirmed</span>
                      ) : (
                        <span className="font-medium text-rose-600">Reversed</span>
                      )}
                    </div>
                    {isAdmin && payment.confirmationStatus === 'CONFIRMED' && (
                      <div className="pt-1.5">
                        {confirmReversePayId === payment.id ? (
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => {
                                onReversePayment(invoice.id, payment.id);
                                setConfirmReversePayId(null);
                              }}
                              className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white"
                            >
                              Confirm Reverse
                            </button>
                            <button
                              onClick={() => setConfirmReversePayId(null)}
                              className="rounded-lg border border-[#DCE5EE] px-2.5 py-1.5 text-[#64788E]"
                            >
                              {t('inv.cancel')}
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setConfirmReversePayId(payment.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#DCE5EE] bg-white px-2.5 py-1.5 font-medium text-[#546A80]"
                          >
                            <RotateCcw className="h-3 w-3" />
                            {t('inv.reverse')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="border-b border-[#EEF3F8] text-[#64788E]">
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-5 py-3 font-medium">Bill &amp; Client</th>
                  <th className="px-5 py-3 font-medium">Method &amp; Ref</th>
                  <th className="px-5 py-3 text-end font-medium">Amount</th>
                  <th className="px-5 py-3 font-medium">Verification</th>
                  {isAdmin && <th className="px-5 py-3 text-end font-medium">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {settledPayments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-6 text-center text-xs text-[#8396A8]">
                      No confirmed or reversed receipts match your filter.
                    </td>
                  </tr>
                ) : (
                  settledPayments.map(({ invoice, payment }) => (
                    <tr key={payment.id} className="hover:bg-[#FAFBFD]">
                      <td className="font-mono-tech whitespace-nowrap px-5 py-3 text-[#64788E]">
                        {payment.date}
                      </td>
                      <td className="px-5 py-3">
                        <span className="font-mono-tech font-semibold text-[#2E6FA3]">
                          {invoice.invoiceNumber}
                        </span>
                        <span className="ms-2 text-[#112336]">{invoice.clientCompany}</span>
                      </td>
                      <td className="px-5 py-3 text-[#546A80]">
                        {payment.method} · <span className="font-mono-tech">{payment.reference}</span>
                      </td>
                      <td
                        className={`font-mono-tech px-5 py-3 text-end font-semibold ${
                          payment.confirmationStatus === 'REVERSED'
                            ? 'text-rose-600 line-through'
                            : 'text-[#112336]'
                        }`}
                      >
                        PKR {payment.amount.toLocaleString()}
                      </td>
                      <td className="px-5 py-3">
                        {payment.confirmationStatus === 'CONFIRMED' ? (
                          <div className="text-emerald-700">
                            <span className="font-semibold">Confirmed</span>
                            {payment.confirmedBy && (
                              <span className="ms-1 text-[11px] text-[#8396A8]">
                                by {payment.confirmedBy}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="font-medium text-rose-600">Reversed</span>
                        )}
                      </td>
                      {isAdmin && (
                        <td className="px-5 py-3 text-end">
                          {payment.confirmationStatus === 'CONFIRMED' ? (
                            confirmReversePayId === payment.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  onClick={() => {
                                    onReversePayment(invoice.id, payment.id);
                                    setConfirmReversePayId(null);
                                  }}
                                  className="rounded-lg bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-700"
                                >
                                  Confirm Reverse
                                </button>
                                <button
                                  onClick={() => setConfirmReversePayId(null)}
                                  className="rounded-lg border border-[#DCE5EE] px-2 py-1 text-[#64788E]"
                                >
                                  {t('inv.cancel')}
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => setConfirmReversePayId(payment.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#DCE5EE] bg-white px-2.5 py-1 font-medium text-[#546A80] hover:border-rose-300 hover:text-rose-700"
                              >
                                <RotateCcw className="h-3 w-3" />
                                {t('inv.reverse')}
                              </button>
                            )
                          ) : (
                            <span className="text-[#94A4B5]">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            </div>
          </div>

          {/* Financial & Invoice Forensic Audit Activity */}
          {(() => {
            const financeLogs = auditLogs
              .filter(
                (l) =>
                  !l.category ||
                  l.category === 'FINANCE' ||
                  l.category === 'INVOICE' ||
                  l.category === 'RATE_CARD'
              )
              .slice(0, 15);
            return (
              <div className="rounded-xl border border-[#E5ECF3] bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF3F8] px-4 py-3 sm:px-5 sm:py-3.5">
                  <div>
                    <h2 className="text-sm font-semibold text-[#112336]">
                      Financial &amp; Invoice Audit Log ({financeLogs.length})
                    </h2>
                    <p className="text-[11px] text-[#64788E]">
                      Immutable record of every bill creation, edit, confirmation, reversal, and rate change.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onExportFinanceAudit}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-1.5 text-xs font-medium text-[#334B63] hover:border-[#79B3DB]"
                  >
                    <Download className="h-3.5 w-3.5 text-[#4F94C4]" />
                    Export Finance Logs CSV
                  </button>
                </div>

                {/* Mobile Finance Audit List */}
                <div className="divide-y divide-[#F1F5F9] md:hidden">
                  {financeLogs.length === 0 ? (
                    <div className="px-4 py-5 text-center text-xs text-[#8396A8]">
                      No financial actions recorded yet.
                    </div>
                  ) : (
                    financeLogs.map((log) => (
                      <div key={log.id} className="space-y-1 p-3.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-tech text-[11px] font-medium text-[#2E6FA3]">
                            {log.target}
                          </span>
                          {typeof log.amountPkr === 'number' && (
                            <span className="font-mono-tech font-semibold text-[#112336]">
                              PKR {log.amountPkr.toLocaleString()}
                            </span>
                          )}
                        </div>
                        <div className="text-[#475D73]">{log.action}</div>
                        <div className="flex items-center justify-between text-[10px] text-[#8396A8]">
                          <span>{log.actor}</span>
                          <span className="font-mono-tech">{log.timestamp}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-start text-xs">
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {financeLogs.length === 0 ? (
                      <tr>
                        <td className="px-5 py-5 text-center text-xs text-[#8396A8]">
                          No financial actions recorded yet.
                        </td>
                      </tr>
                    ) : (
                      financeLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-[#FAFBFD]">
                          <td className="font-mono-tech whitespace-nowrap px-5 py-3 text-[11px] text-[#8396A8]">
                            {log.timestamp}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 font-medium text-[#112336]">
                            {log.actor}
                          </td>
                          <td className="px-3 py-3 text-[#475D73]">{log.action}</td>
                          <td className="font-mono-tech whitespace-nowrap px-3 py-3 text-end font-semibold text-[#112336]">
                            {typeof log.amountPkr === 'number'
                              ? `PKR ${log.amountPkr.toLocaleString()}`
                              : '—'}
                          </td>
                          <td className="font-mono-tech whitespace-nowrap px-5 py-3 text-end text-[11px] text-[#2E6FA3]">
                            {log.target}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: BASIC RATE SETUP (MASTER PRICE CARD)                          */}
      {/* =================================================================== */}
      {subTab === 'rates' && (
        <div className="space-y-5">
          {isAdmin ? (
            <form
              onSubmit={handleAddRateSubmit}
              className="rounded-xl border border-[#E5ECF3] bg-white p-4 sm:p-5"
            >
              <div className="mb-3 text-xs font-semibold text-[#112336]">
                Add Basic Rate (Master Price Card)
              </div>
              <div className="grid gap-3 sm:grid-cols-5">
                <div>
                  <label className="mb-1 block text-[11px] text-[#64788E]">1. Material</label>
                  <input
                    required
                    value={newRate.material}
                    onChange={(e) => setNewRate({ ...newRate, material: e.target.value })}
                    placeholder="Mild Steel (MS)"
                    className="w-full rounded-lg border border-[#DCE5EE] px-3 py-2 text-xs focus:border-[#4F94C4] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#64788E]">2. Gauge</label>
                  <input
                    required
                    value={newRate.gauge}
                    onChange={(e) => setNewRate({ ...newRate, gauge: e.target.value })}
                    placeholder="14G (2.0 mm)"
                    className="font-mono-tech w-full rounded-lg border border-[#DCE5EE] px-3 py-2 text-xs focus:border-[#4F94C4] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#64788E]">
                    3. Machine Work (rft)
                  </label>
                  <select
                    value={newRate.machineWork}
                    onChange={(e) =>
                      setNewRate({
                        ...newRate,
                        machineWork: e.target.value as 'CNC Cutting' | 'CNC Bending',
                      })
                    }
                    className="w-full rounded-lg border border-[#DCE5EE] bg-white px-3 py-2 text-xs focus:border-[#4F94C4] focus:outline-none"
                  >
                    <option value="CNC Cutting">CNC Cutting</option>
                    <option value="CNC Bending">CNC Bending</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#64788E]">
                    4. Rate / Foot (PKR)
                  </label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={newRate.ratePerFoot}
                    onChange={(e) =>
                      setNewRate({ ...newRate, ratePerFoot: Number(e.target.value) })
                    }
                    className="font-mono-tech w-full rounded-lg border border-[#DCE5EE] px-3 py-2 text-xs focus:border-[#4F94C4] focus:outline-none"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    className="w-full rounded-lg bg-[#2E6FA3] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#1E4E79]"
                  >
                    + Add Rate
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <div className="rounded-xl border border-[#E5ECF3] bg-white px-5 py-3 text-xs text-[#64788E]">
              Read-only view — only <strong className="text-[#112336]">Super Admin / Admin</strong>{' '}
              can add or modify master basic rates.
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-1">
              {(['All', 'CNC Cutting', 'CNC Bending'] as const).map((w) => (
                <button
                  key={w}
                  onClick={() => setRateWorkFilter(w)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    rateWorkFilter === w
                      ? 'bg-[#EBF4FB] font-semibold text-[#1E4E79]'
                      : 'text-[#64788E] hover:text-[#112336]'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-56">
              <Search className="absolute top-2.5 start-3 h-3.5 w-3.5 text-[#94A4B5]" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search material or gauge..."
                className="w-full rounded-lg border border-[#E5ECF3] bg-white py-1.5 pe-3 ps-8 text-xs focus:border-[#79B3DB] focus:outline-none"
              />
            </div>
          </div>

          {/* Mobile Rate Cards */}
          <div className="space-y-2.5 md:hidden">
            {filteredRates.map((rate) => {
              const isEditing = editingRateId === rate.id;
              return (
                <div
                  key={rate.id}
                  className="rounded-xl border border-[#E5ECF3] bg-white p-3.5 text-xs shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-[#112336]">{rate.material}</div>
                      <div className="mt-0.5 text-[11px] text-[#64788E]">
                        <span className="font-mono-tech text-[#334B63]">{rate.gauge}</span> ·{' '}
                        {rate.machineWork}
                      </div>
                    </div>
                    <div className="font-mono-tech text-[10px] text-[#8396A8]">
                      {rate.updatedAt}
                    </div>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#F1F5F9] pt-2.5">
                    {isEditing ? (
                      <div className="flex w-full items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          value={editingValue}
                          onChange={(e) => setEditingValue(Number(e.target.value))}
                          className="font-mono-tech flex-1 rounded-lg border border-[#79B3DB] px-2.5 py-1.5 text-xs"
                        />
                        <button
                          onClick={() => {
                            if (editingValue > 0) onUpdateRate(rate.id, editingValue);
                            setEditingRateId(null);
                          }}
                          className="rounded-lg bg-[#2E6FA3] px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          {t('inv.save')}
                        </button>
                        <button
                          onClick={() => setEditingRateId(null)}
                          className="p-1.5 text-[#8396A8]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="font-mono-tech text-sm font-bold text-[#2E6FA3]">
                          PKR {rate.ratePerFoot.toLocaleString()} / rft
                        </span>
                        {isAdmin && (
                          <div className="inline-flex items-center gap-2">
                            <button
                              onClick={() => {
                                setEditingRateId(rate.id);
                                setEditingValue(rate.ratePerFoot);
                              }}
                              title="Edit rate"
                              className="rounded-lg border border-[#DCE5EE] p-1.5 text-[#546A80]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => onDeleteRate(rate.id)}
                              title="Delete rate"
                              className="rounded-lg border border-[#DCE5EE] p-1.5 text-rose-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden overflow-x-auto rounded-xl border border-[#E5ECF3] bg-white md:block">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="border-b border-[#EEF3F8] text-[#64788E]">
                  <th className="px-5 py-3 font-medium">Material</th>
                  <th className="px-5 py-3 font-medium">Gauge</th>
                  <th className="px-5 py-3 font-medium">Machine Work (Running Foot)</th>
                  <th className="px-5 py-3 text-end font-medium">Rate per Foot</th>
                  <th className="px-5 py-3 font-medium">Updated</th>
                  {isAdmin && <th className="px-5 py-3 text-end font-medium">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {filteredRates.map((rate) => {
                  const isEditing = editingRateId === rate.id;
                  return (
                    <tr key={rate.id} className="hover:bg-[#FAFBFD]">
                      <td className="px-5 py-3.5 font-semibold text-[#112336]">{rate.material}</td>
                      <td className="font-mono-tech px-5 py-3.5 text-[#334B63]">{rate.gauge}</td>
                      <td className="px-5 py-3.5 text-[#546A80]">{rate.machineWork}</td>
                      <td className="px-5 py-3.5 text-end">
                        {isEditing ? (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <input
                              type="number"
                              min={1}
                              value={editingValue}
                              onChange={(e) => setEditingValue(Number(e.target.value))}
                              className="font-mono-tech w-24 rounded border border-[#79B3DB] px-2 py-1 text-end text-xs"
                            />
                            <button
                              onClick={() => {
                                if (editingValue > 0) onUpdateRate(rate.id, editingValue);
                                setEditingRateId(null);
                              }}
                              className="rounded bg-[#2E6FA3] px-2 py-1 text-[11px] font-semibold text-white"
                            >
                              {t('inv.save')}
                            </button>
                            <button
                              onClick={() => setEditingRateId(null)}
                              className="text-[#8396A8] hover:text-[#112336]"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="font-mono-tech font-semibold text-[#2E6FA3]">
                            PKR {rate.ratePerFoot.toLocaleString()} / rft
                          </span>
                        )}
                      </td>
                      <td className="font-mono-tech px-5 py-3.5 text-[11px] text-[#8396A8]">
                        {rate.updatedAt}
                      </td>
                      {isAdmin && (
                        <td className="px-5 py-3.5 text-end">
                          <div className="inline-flex items-center gap-2">
                            <button
                              onClick={() => {
                                setEditingRateId(rate.id);
                                setEditingValue(rate.ratePerFoot);
                              }}
                              title="Edit rate"
                              className="text-[#64788E] hover:text-[#2E6FA3]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => onDeleteRate(rate.id)}
                              title="Delete rate"
                              className="text-[#8396A8] hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
