import React from 'react';
import { ArrowRight, Download } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import {
  CypCutJob,
  DocumentItem,
  Invoice,
  StaffMember,
  WebsiteInquiry,
  getInvoiceConfirmedPaid,
  getInvoiceTotal,
} from '../types';

interface Props {
  invoices: Invoice[];
  staff: StaffMember[];
  documents: DocumentItem[];
  jobs: CypCutJob[];
  inquiries: WebsiteInquiry[];
  onNavigate: (tab: 'cypcut' | 'invoicing' | 'documents' | 'staff' | 'cms') => void;
}

export const OverviewAndReports: React.FC<Props> = ({
  invoices,
  staff,
  documents,
  jobs,
  inquiries,
  onNavigate,
}) => {
  const { t } = useI18n();
  const billedInvoices = invoices.filter((inv) => inv.docType === 'Invoice');
  const quotationCount = invoices.length - billedInvoices.length;
  const totalBilled = billedInvoices.reduce((sum, inv) => sum + getInvoiceTotal(inv), 0);
  const confirmedCollected = billedInvoices.reduce(
    (sum, inv) => sum + getInvoiceConfirmedPaid(inv),
    0
  );
  const outstanding = Math.max(0, totalBilled - confirmedCollected);
  const pendingPayments = billedInvoices
    .flatMap((i) => i.payments)
    .filter((p) => p.confirmationStatus === 'PENDING').length;

  const activeStaffCount = staff.filter((s) => s.status === 'Active').length;
  const heldJobs = jobs.filter((j) => j.releaseStatus === 'PAYMENT_HOLD').length;
  const releasedJobs = jobs.length - heldJobs;
  const newRfqs = inquiries.filter((i) => i.status === 'New').length;
  const pinnedDocs = documents.filter((d) => d.pinnedOffline).length;

  const exportCsvReport = () => {
    const headers = ['Invoice', 'Client', 'Date', 'Total (PKR)', 'Confirmed Paid', 'Balance'];
    const rows = invoices.map((inv) => {
      const total = getInvoiceTotal(inv);
      const paid = getInvoiceConfirmedPaid(inv);
      return [inv.invoiceNumber, `"${inv.clientCompany}"`, inv.issueDate, total, paid, total - paid].join(',');
    });
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'qaswa-financial-report.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Plain Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold tracking-tight text-[#112336]">{t('ov.title')}</h1>
        <button
          onClick={exportCsvReport}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-1.5 text-xs font-medium text-[#334B63] transition hover:border-[#79B3DB] hover:text-[#112336]"
        >
          <Download className="h-3.5 w-3.5 text-[#4F94C4]" />
          {t('ov.exportCsv')}
        </button>
      </div>

      {/* 4 Plain Clean Stat Tiles */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-[#E5ECF3] bg-white p-5">
          <div className="text-xs font-medium text-[#64788E]">{t('ov.totalBilled')}</div>
          <div className="font-mono-tech mt-1.5 text-xl font-bold text-[#112336]">
            PKR {totalBilled.toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-[#8396A8]">
            {billedInvoices.length} {t('ov.invoices')}
            {quotationCount > 0 ? ` · ${quotationCount} ${t('ov.quotes')}` : ''}
          </div>
        </div>

        <div className="rounded-xl border border-[#E5ECF3] bg-white p-5">
          <div className="text-xs font-medium text-[#64788E]">{t('ov.confirmedPaid')}</div>
          <div className="font-mono-tech mt-1.5 text-xl font-bold text-[#2E6FA3]">
            PKR {confirmedCollected.toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-[#8396A8]">
            <span className="font-mono-tech">PKR {outstanding.toLocaleString()}</span> {t('ov.due')}
          </div>
        </div>

        <button
          onClick={() => onNavigate('cypcut')}
          className="rounded-xl border border-[#E5ECF3] bg-white p-5 text-start transition hover:border-[#79B3DB]"
        >
          <div className="text-xs font-medium text-[#64788E]">{t('ov.cypcutQueue')}</div>
          <div className="mt-1.5 whitespace-nowrap text-lg font-bold text-[#112336]">
            <span className="font-mono-tech">{releasedJobs}</span> {t('ov.ready')} ·{' '}
            <span className="font-mono-tech">{heldJobs}</span> {t('ov.held')}
          </div>
          <div className="mt-1 text-[11px] text-[#8396A8]">
            {pendingPayments} {t('ov.pendingConfirm')}
          </div>
        </button>

        <button
          onClick={() => onNavigate('staff')}
          className="rounded-xl border border-[#E5ECF3] bg-white p-5 text-start transition hover:border-[#79B3DB]"
        >
          <div className="text-xs font-medium text-[#64788E]">{t('ov.staffAttendance')}</div>
          <div className="mt-1.5 text-xl font-bold text-[#112336]">
            <span className="font-mono-tech">{activeStaffCount}</span>{' '}
            <span className="text-sm font-semibold text-[#64788E]">{t('ov.active')}</span>
          </div>
          <div className="mt-1 text-[11px] text-[#8396A8]">
            {newRfqs} {t('ov.newRfq')} · {pinnedDocs} {t('ov.offlineDocs')}
          </div>
        </button>
      </div>

      {/* Clean 2-Column Overview */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Plain Deposit Status Table */}
        <div className="rounded-xl border border-[#E5ECF3] bg-white lg:col-span-8">
          <div className="flex items-center justify-between border-b border-[#EEF3F8] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[#112336]">{t('ov.releaseTable')}</h2>
            <button
              onClick={() => onNavigate('invoicing')}
              className="text-xs font-medium text-[#2E6FA3] hover:underline"
            >
              {t('ov.viewAll')}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="border-b border-[#EEF3F8] text-[#64788E]">
                  <th className="px-5 py-3 font-medium">{t('ov.colInvoice')}</th>
                  <th className="px-5 py-3 font-medium">{t('ov.colClient')}</th>
                  <th className="px-5 py-3 text-end font-medium">{t('ov.colTotal')}</th>
                  <th className="px-5 py-3 font-medium">{t('ov.colConfirmed')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {billedInvoices.map((inv) => {
                  const total = getInvoiceTotal(inv);
                  const confirmed = getInvoiceConfirmedPaid(inv);
                  const pct = total > 0 ? Math.min(100, Math.round((confirmed / total) * 100)) : 0;
                  return (
                    <tr key={inv.id} className="hover:bg-[#FAFBFD]">
                      <td className="font-mono-tech px-5 py-3.5 font-medium text-[#2E6FA3]">
                        {inv.invoiceNumber}
                      </td>
                      <td className="px-5 py-3.5 font-medium text-[#112336]">
                        {inv.clientCompany}
                      </td>
                      <td className="font-mono-tech px-5 py-3.5 text-end text-[#475D73]">
                        PKR {total.toLocaleString()}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="relative h-1.5 w-24 overflow-hidden rounded-full bg-[#EEF3F8]">
                            <div className="absolute top-0 bottom-0 left-1/2 w-[1px] bg-[#94A4B5]" />
                            <div
                              className={`h-full rounded-full ${
                                pct >= 50 ? 'bg-[#4F94C4]' : 'bg-amber-400'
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
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Plain Pending Actions */}
        <div className="rounded-xl border border-[#E5ECF3] bg-white lg:col-span-4">
          <div className="border-b border-[#EEF3F8] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[#112336]">{t('ov.pendingActions')}</h2>
          </div>
          <div className="divide-y divide-[#F1F5F9] px-5">
            {pendingPayments > 0 && (
              <button
                onClick={() => onNavigate('invoicing')}
                className="flex w-full items-center justify-between py-3.5 text-start text-xs hover:text-[#2E6FA3]"
              >
                <div>
                  <div className="font-semibold text-[#112336]">{t('ov.confirmDeposit')}</div>
                  <div className="mt-0.5 text-[#7A8DA1]">
                    {pendingPayments} {t('ov.awaitingAdmin')}
                  </div>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-[#94A4B5] rtl:rotate-180" />
              </button>
            )}
            <button
              onClick={() => onNavigate('cypcut')}
              className="flex w-full items-center justify-between py-3.5 text-start text-xs hover:text-[#2E6FA3]"
            >
              <div>
                <div className="font-semibold text-[#112336]">{t('ov.cypcutBridge')}</div>
                <div className="mt-0.5 text-[#7A8DA1]">
                  {releasedJobs} {t('ov.ready')} · {heldJobs} {t('ov.held')}
                </div>
              </div>
              <ArrowRight className="h-3.5 w-3.5 text-[#94A4B5] rtl:rotate-180" />
            </button>
            <button
              onClick={() => onNavigate('cms')}
              className="flex w-full items-center justify-between py-3.5 text-start text-xs hover:text-[#2E6FA3]"
            >
              <div>
                <div className="font-semibold text-[#112336]">{t('ov.websiteRfqs')}</div>
                <div className="mt-0.5 text-[#7A8DA1]">
                  {newRfqs} {t('ov.newRfq')}
                </div>
              </div>
              <ArrowRight className="h-3.5 w-3.5 text-[#94A4B5] rtl:rotate-180" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
