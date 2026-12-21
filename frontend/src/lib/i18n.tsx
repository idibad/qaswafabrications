import React, { createContext, useContext, useEffect, useState } from 'react';

export type Lang = 'en' | 'ur';

const DICTIONARY: Record<Lang, Record<string, string>> = {
  en: {
    // Navbar & Landing
    'nav.services': 'Services',
    'nav.applications': 'Applications',
    'nav.workshop': 'Workshop',
    'nav.quote': 'Quote',
    'nav.getQuote': 'Get Quote',
    'nav.staffLogin': 'Staff Login',
    'hero.ctaQuote': 'Request a Quote',
    'hero.ctaExplore': 'Explore Applications',
    'services.kicker': 'SERVICES',
    'services.heading': 'CNC Cutting & Bending',
    'services.cncTitle': 'CNC Laser Cutting',
    'services.cncDesc':
      'Clean, high-precision profiling for custom doors, windows, railings, grills, and facade panels.',
    'services.bendTitle': 'CNC Sheet Bending',
    'services.bendDesc':
      'Accurate multi-axis hydraulic folding for door frames, window profiles, channels, and facade returns.',
    'apps.kicker': 'WHAT WE FABRICATE',
    'apps.heading': 'Doors, Windows, Railings, Grills & Facade CNC',
    'workshop.kicker': 'IN-HOUSE FACILITY',
    'workshop.heading': 'Inside Qaswa Fabrications',
    'rfq.kicker': 'CONTACT & QUOTE',
    'rfq.heading': 'Start Your Fabrication Order',
    'rfq.subtitle': 'Share your CAD drawing or dimensions for fast CNC cutting & bending pricing.',
    'rfq.submit': 'Send Quote Request',
    'rfq.attach': 'Attach DXF / PDF (Optional)',
    'rfq.sent': 'Inquiry submitted successfully — our team will respond shortly.',
    'footer.copy': 'Qaswa Fabrications · CNC Cutting & Bending',

    // Login
    'login.back': 'Back to Website',
    'login.title': 'Sign in',
    'login.subtitle': 'Sign in with your Qaswa Fabrications staff account.',
    'login.email': 'Email',
    'login.password': 'Password',
    'login.submit': 'Sign In',
    'login.signingIn': 'Signing in...',

    // Sidebar & Shell
    'tab.overview': 'Overview & Reports',
    'tab.cypcut': 'CypCut Machine Queue',
    'tab.invoicing': 'Quotations & Invoicing',
    'tab.documents': 'Document Vault',
    'tab.staff': 'Staff Directory',
    'tab.cms': 'Website CMS & RFQs',
    'tab.roles': 'Users, Roles & Audit',
    'shell.website': 'Website',
    'shell.logout': 'Logout',
    'shell.liveDb': 'Live Server DB',
    'shell.offline': 'Offline Mode',
    'shell.syncNow': 'Sync',
    'shell.syncing': 'Syncing...',

    // Overview
    'ov.title': 'Overview',
    'ov.exportCsv': 'Export CSV',
    'ov.totalBilled': 'Total Billed',
    'ov.confirmedPaid': 'Confirmed Paid',
    'ov.cypcutQueue': 'CypCut Queue',
    'ov.staffAttendance': 'Active Staff',
    'ov.active': 'Active',
    'ov.releaseTable': 'Invoice & 50% Release Status',
    'ov.viewAll': 'View all',
    'ov.pendingActions': 'Pending Actions',
    'ov.invoices': 'invoices',
    'ov.quotes': 'quotes',
    'ov.due': 'due',
    'ov.ready': 'Ready',
    'ov.held': 'Held',
    'ov.pendingConfirm': 'pending confirmation',
    'ov.newRfq': 'new RFQ',
    'ov.offlineDocs': 'offline docs',
    'ov.colInvoice': 'Invoice',
    'ov.colClient': 'Client',
    'ov.colTotal': 'Total',
    'ov.colConfirmed': 'Confirmed',
    'ov.confirmDeposit': 'Confirm deposit',
    'ov.awaitingAdmin': 'awaiting Admin',
    'ov.cypcutBridge': 'CypCut bridge',
    'ov.websiteRfqs': 'Website RFQs',

    // Invoicing & Rates
    'inv.title': 'Quotations, Invoices & Bill Confirmations',
    'inv.sub': "Priced directly from Admin's Basic Rate Setup (PKR / running foot).",
    'inv.newQuote': 'New Quotation',
    'inv.newInvoice': 'New Invoice',
    'inv.tabQuotes': 'Quotations',
    'inv.tabInvoices': 'Invoices',
    'inv.tabConfirm': 'Bill Confirmations',
    'inv.tabDocs': 'Quotations & Invoices',
    'inv.tabRates': 'Basic Rate Setup',
    'inv.back': 'Back',
    'inv.save': 'Save',
    'inv.cancel': 'Cancel',
    'inv.pendingConfirm': 'Pending Confirmation',
    'inv.confirmBill': 'Confirm Bill',
    'inv.reject': 'Reject',
    'inv.reverse': 'Reverse',
    'inv.convert': 'Convert to Invoice',
    'inv.recordPay': '+ Payment',

    // CypCut
    'cc.title': 'CypCut Queue',
    'cc.sub': 'Files release to AORE Laser automatically once ≥50% payment is confirmed by Admin.',
    'cc.open': 'Open in CypCut',
    'cc.complete': 'Mark Complete',
    'cc.paymentHold': 'Payment Hold',
    'cc.locked': 'Locked',
    'cc.folders': 'AORE Laser PC Folders',

    // Documents & Staff
    'doc.title': 'Documents',
    'doc.sub': 'CAD drawings, POs, and HR files.',
    'doc.upload': 'Upload',
    'doc.download': 'Download',
    'doc.sendCypcut': 'Send to CypCut',
    'staff.title': 'Staff Directory',
    'staff.sub': 'Employee directory and workshop roles.',
    'staff.add': 'Add Staff',
    'staff.edit': 'Edit Staff',

    // CMS & Users
    'cms.title': 'Website CMS',
    'cms.sub': 'Landing page content and RFQ inbox.',
    'cms.liveSite': 'Live Site',
    'users.title': 'Users, Roles & Audit Log',
    'users.create': 'Add User',
    'users.edit': 'Edit User',
    'users.changePass': 'Change Password',
    'common.edit': 'Edit',
    'common.delete': 'Delete',
    'common.confirmDelete': 'Confirm Delete',
  },
  ur: {
    // Navbar & Landing
    'nav.services': 'خدمات',
    'nav.applications': 'کام کی اقسام',
    'nav.workshop': 'ورکشاپ',
    'nav.quote': 'کوٹیشن',
    'nav.getQuote': 'کوٹیشن حاصل کریں',
    'nav.staffLogin': 'اسٹاف لاگ ان',
    'hero.ctaQuote': 'کوٹیشن کی درخواست کریں',
    'hero.ctaExplore': 'ہمارا کام دیکھیں',
    'services.kicker': 'ہماری خدمات',
    'services.heading': 'سی این سی کٹنگ اور بینڈنگ',
    'services.cncTitle': 'سی این سی لیزر کٹنگ',
    'services.cncDesc':
      'دروازوں، کھڑکیوں، ریلنگز، گرلز اور فساڈ پینلز کے لیے صاف اور معیاری لیزر کٹنگ۔',
    'services.bendTitle': 'سی این سی شیٹ بینڈنگ',
    'services.bendDesc':
      'ڈور فریمز، ونڈو پروفائلز، چینلز اور فساڈ پینلز کی درست ہائیڈرولک بینڈنگ۔',
    'apps.kicker': 'ہم کیا تیار کرتے ہیں',
    'apps.heading': 'دروازے، کھڑکیاں، ریلنگز، گرلز اور فساڈ سی این سی',
    'workshop.kicker': 'ان ہاؤس ورکشاپ',
    'workshop.heading': 'قصوۃ فیبریکیشنز ورکشاپ',
    'rfq.kicker': 'رابطہ اور کوٹیشن',
    'rfq.heading': 'اپنا فیبریکیشن آرڈر شروع کریں',
    'rfq.subtitle': 'تیز سی این سی کٹنگ اور بینڈنگ ریٹ کے لیے اپنی CAD ڈرائنگ یا پیمائش بھیجیں۔',
    'rfq.submit': 'کوٹیشن درخواست بھیجیں',
    'rfq.attach': 'DXF / PDF فائل منسلک کریں (اختیاری)',
    'rfq.sent': 'آپ کی درخواست موصول ہو گئی ہے — ہماری ٹیم جلد رابطہ کرے گی۔',
    'footer.copy': 'قصوۃ فیبریکیشنز · سی این سی کٹنگ اور بینڈنگ',

    // Login
    'login.back': 'ویب سائٹ پر واپس جائیں',
    'login.title': 'سائن ان',
    'login.subtitle': 'اپنے قصوۃ فیبریکیشنز اسٹاف اکاؤنٹ سے لاگ ان کریں۔',
    'login.email': 'ای میل',
    'login.password': 'پاس ورڈ',
    'login.submit': 'لاگ ان کریں',
    'login.signingIn': 'لاگ ان ہو رہا ہے...',

    // Sidebar & Shell
    'tab.overview': 'جائزہ اور رپورٹس',
    'tab.cypcut': 'CypCut مشین قطار',
    'tab.invoicing': 'کوٹیشن اور انوائسنگ',
    'tab.documents': 'دستاویزات (والٹ)',
    'tab.staff': 'اسٹاف ڈائریکٹری',
    'tab.cms': 'ویب سائٹ اور آر ایف کیو',
    'tab.roles': 'صارفین، رولز اور آڈٹ',
    'shell.website': 'ویب سائٹ',
    'shell.logout': 'لاگ آؤٹ',
    'shell.liveDb': 'لائیو سرور ڈیٹابیس',
    'shell.offline': 'آف لائن موڈ',
    'shell.syncNow': 'سنک کریں',
    'shell.syncing': 'سنک ہو رہا ہے...',

    // Overview
    'ov.title': 'جائزہ',
    'ov.exportCsv': 'CSV ڈاؤن لوڈ',
    'ov.totalBilled': 'کل بلنگ',
    'ov.confirmedPaid': 'تصدیق شدہ ادائیگی',
    'ov.cypcutQueue': 'CypCut قطار',
    'ov.staffAttendance': 'فعال اسٹاف',
    'ov.active': 'فعال',
    'ov.releaseTable': 'انوائس اور 50% ریلیز اسٹیٹس',
    'ov.viewAll': 'سب دیکھیں',
    'ov.pendingActions': 'زیر التواء کام',
    'ov.invoices': 'انوائسز',
    'ov.quotes': 'کوٹیشنز',
    'ov.due': 'بقایا',
    'ov.ready': 'تیار',
    'ov.held': 'ہولڈ',
    'ov.pendingConfirm': 'تصدیق کے منتظر',
    'ov.newRfq': 'نئی درخواستیں',
    'ov.offlineDocs': 'آف لائن فائلیں',
    'ov.colInvoice': 'انوائس',
    'ov.colClient': 'کلائنٹ',
    'ov.colTotal': 'کل رقم',
    'ov.colConfirmed': 'تصدیق شدہ',
    'ov.confirmDeposit': 'ڈپازٹ کی تصدیق کریں',
    'ov.awaitingAdmin': 'ایڈمن کی تصدیق کے منتظر',
    'ov.cypcutBridge': 'CypCut برج',
    'ov.websiteRfqs': 'ویب سائٹ درخواستیں',

    // Invoicing & Rates
    'inv.title': 'کوٹیشن، انوائسز اور بل تصدیق',
    'inv.sub': 'تمام کوٹیشنز اور انوائسز ایڈمن کے بنیادی ریٹ (فی رننگ فٹ) سے خودکار حساب کرتی ہیں۔',
    'inv.newQuote': 'نیا کوٹیشن',
    'inv.newInvoice': 'نئی انوائس',
    'inv.tabQuotes': 'کوٹیشنز',
    'inv.tabInvoices': 'انوائسز',
    'inv.tabConfirm': 'بل تصدیق',
    'inv.tabDocs': 'کوٹیشن اور انوائسز',
    'inv.tabRates': 'بنیادی ریٹ سیٹ اپ',
    'inv.back': 'واپس',
    'inv.save': 'محفوظ کریں',
    'inv.cancel': 'منسوخ کریں',
    'inv.pendingConfirm': 'تصدیق کے منتظر',
    'inv.confirmBill': 'بل تصدیق کریں',
    'inv.reject': 'مسترد کریں',
    'inv.reverse': 'واپس کریں',
    'inv.convert': 'انوائس میں بدلیں',
    'inv.recordPay': '+ ادائیگی',

    // CypCut
    'cc.title': 'CypCut مشین قطار',
    'cc.sub': 'ایڈمن کی 50% ادائیگی کی تصدیق کے بعد فائلیں خودکار AORE لیزر پر ریلیز ہوتی ہیں۔',
    'cc.open': 'CypCut میں کھولیں',
    'cc.complete': 'مکمل مارک کریں',
    'cc.paymentHold': 'ادائیگی پر ہولڈ',
    'cc.locked': 'لاکڈ',
    'cc.folders': 'AORE لیزر پی سی فولڈرز',

    // Documents & Staff
    'doc.title': 'دستاویزات',
    'doc.sub': 'CAD ڈرائنگز، پرچیز آرڈرز اور HR فائلیں۔',
    'doc.upload': 'اپ لوڈ کریں',
    'doc.download': 'ڈاؤن لوڈ',
    'doc.sendCypcut': 'CypCut پر بھیجیں',
    'staff.title': 'اسٹاف ڈائریکٹری',
    'staff.sub': 'ملازمین کی فہرست اور ورکشاپ تفصیلات۔',
    'staff.add': 'نیا اسٹاف',
    'staff.edit': 'اسٹاف ترمیم کریں',

    // CMS & Users
    'cms.title': 'ویب سائٹ مینجمنٹ',
    'cms.sub': 'لینڈنگ پیج مواد اور کوٹیشن ان باکس۔',
    'cms.liveSite': 'لائیو ویب سائٹ',
    'users.title': 'صارفین، رولز اور آڈٹ لاگ',
    'users.create': 'نیا صارف شامل کریں',
    'users.edit': 'صارف ترمیم کریں',
    'users.changePass': 'پاس ورڈ تبدیل کریں',
    'common.edit': 'ترمیم',
    'common.delete': 'حذف کریں',
    'common.confirmDelete': 'حذف کی تصدیق',
  },
};

interface I18nContextValue {
  lang: Lang;
  isRtl: boolean;
  setLang: (lang: Lang) => void;
  toggleLang: () => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'en',
  isRtl: false,
  setLang: () => {},
  toggleLang: () => {},
  t: (k) => k,
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Lang>(() => {
    if (typeof window === 'undefined') return 'en';
    const saved = window.localStorage.getItem('qaswa_lang');
    return saved === 'ur' ? 'ur' : 'en';
  });

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
    document.title =
      lang === 'ur'
        ? 'قصوۃ فیبریکیشنز — سی این سی کٹنگ اور شیٹ میٹل بینڈنگ'
        : 'Qaswa Fabrications — Precision CNC Cutting & Sheet Metal Bending';
    window.localStorage.setItem('qaswa_lang', lang);
  }, [lang]);

  const setLang = (next: Lang) => setLangState(next);
  const toggleLang = () => setLangState((prev) => (prev === 'en' ? 'ur' : 'en'));
  const t = (key: string) => DICTIONARY[lang][key] || DICTIONARY.en[key] || key;

  return (
    <I18nContext.Provider value={{ lang, isRtl: lang === 'ur', setLang, toggleLang, t }}>
      {children}
    </I18nContext.Provider>
  );
};

export function useI18n() {
  return useContext(I18nContext);
}
