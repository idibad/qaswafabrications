import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  FileUp,
  Lock,
  Mail,
  MapPin,
  Phone,
} from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { CmsContent, CmsProject, WebsiteInquiry } from '../types';

interface Props {
  cmsContent: CmsContent;
  projects: CmsProject[];
  onSubmitInquiry: (
    inquiry: Omit<WebsiteInquiry, 'id' | 'status' | 'createdAt'>,
    file?: File | null
  ) => void;
  onEnterLogin: () => void;
}

const APPLICATION_TABS = ['All', 'Doors', 'Windows', 'Railings', 'Grills', 'Facade CNC'] as const;

const URDU_CAT_LABELS: Record<string, string> = {
  All: 'سب',
  Doors: 'دروازے',
  Windows: 'کھڑکیاں',
  Railings: 'ریلنگز',
  Grills: 'گرلز',
  'Facade CNC': 'فساڈ سی این سی',
};

export const CorporateWebsite: React.FC<Props> = ({
  cmsContent,
  projects,
  onSubmitInquiry,
  onEnterLogin,
}) => {
  const { lang, setLang, t } = useI18n();
  const [selectedApp, setSelectedApp] = useState<string>('All');
  const [submitted, setSubmitted] = useState(false);
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [form, setForm] = useState({
    name: '',
    company: '',
    email: '',
    phone: '',
    service: 'Facade CNC',
    material: 'Mild Steel',
    thickness: '3.0 mm',
    quantity: '20 pcs',
    attachmentName: '',
    notes: '',
  });

  const publishedProjects = projects.filter((p) => p.published);
  const filteredProjects =
    selectedApp === 'All'
      ? publishedProjects
      : publishedProjects.filter((p) => p.category === selectedApp);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name || !form.company || !form.email) return;
    onSubmitInquiry(form, attachedFile);
    setSubmitted(true);
    setAttachedFile(null);
    setForm({
      name: '',
      company: '',
      email: '',
      phone: '',
      service: 'Facade CNC',
      material: 'Mild Steel',
      thickness: '3.0 mm',
      quantity: '20 pcs',
      attachmentName: '',
      notes: '',
    });
    setTimeout(() => setSubmitted(false), 5000);
  };

  return (
    <div className="min-h-screen bg-white text-[#112336]">
      {/* Minimal Architectural Header */}
      <header className="sticky top-0 z-30 border-b border-[#E5ECF3] bg-white/90 backdrop-blur-md">
        <div className="silver-bar h-[2px] w-full" />
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5 sm:px-8">
          <a href="#" className="flex items-center">
            <img
              src="/qaswa-logo.png"
              alt="Qaswa Fabrications"
              className="h-9 w-auto object-contain sm:h-10"
            />
          </a>

          <nav className="hidden items-center gap-8 text-sm font-semibold text-[#475D73] md:flex">
            <a href="#services" className="transition hover:text-[#2E6FA3]">
              {t('nav.services')}
            </a>
            <a href="#applications" className="transition hover:text-[#2E6FA3]">
              {t('nav.applications')}
            </a>
            <a href="#workshop" className="transition hover:text-[#2E6FA3]">
              {t('nav.workshop')}
            </a>
            <a href="#rfq" className="transition hover:text-[#2E6FA3]">
              {t('nav.quote')}
            </a>
          </nav>

          <div className="flex items-center gap-2">
            {/* Bilingual EN / اردو Toggle */}
            <div className="inline-flex overflow-hidden rounded-lg border border-[#DCE5EE] bg-[#FAFBFD] text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2.5 py-1.5 transition ${
                  lang === 'en' ? 'bg-[#2E6FA3] text-white' : 'text-[#546A80]'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang('ur')}
                className={`px-2.5 py-1.5 transition ${
                  lang === 'ur' ? 'bg-[#2E6FA3] text-white' : 'text-[#546A80]'
                }`}
              >
                اردو
              </button>
            </div>

            <a
              href="#rfq"
              className="metallic-sheen qaswa-blue-gradient hidden rounded-xl px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:brightness-105 sm:inline-flex sm:items-center sm:gap-1.5"
            >
              {t('nav.getQuote')}
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
            </a>
            <button
              onClick={onEnterLogin}
              className="silver-surface inline-flex items-center gap-1.5 rounded-xl border border-[#D4DFE9] px-3.5 py-2 text-xs font-bold text-[#1E4E79] transition hover:border-[#79B3DB]"
            >
              <Lock className="h-3.5 w-3.5 text-[#4F94C4]" />
              {t('nav.staffLogin')}
            </button>
          </div>
        </div>
      </header>

      {/* Clean Editorial Hero */}
      <section className="qaswa-hero-mesh relative overflow-hidden border-b border-[#E5ECF3]">
        <div className="pointer-events-none absolute -top-32 -end-32 h-[380px] w-[380px] rounded-full border-[32px] border-[#79B3DB]/12 animate-spin-slow" />

        <div className="mx-auto max-w-6xl px-5 pt-14 pb-16 sm:px-8 lg:pt-20 lg:pb-24">
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="animate-fade-up text-4xl font-extrabold tracking-tight text-[#112336] sm:text-5xl lg:text-6xl">
              {lang === 'ur'
                ? 'معیاری سی این سی کٹنگ اور شیٹ میٹل بینڈنگ'
                : cmsContent.heroTitle}
            </h1>

            <p className="animate-fade-up-delay-1 mx-auto mt-5 max-w-xl text-base text-[#546A80] sm:text-lg">
              {lang === 'ur'
                ? 'دروازے، کھڑکیاں، ریلنگز، گرلز اور جدید فساڈ سی این سی ان ہاؤس ورکشاپ میں تیار کیے جاتے ہیں۔'
                : cmsContent.heroSubtitle}
            </p>

            <div className="animate-fade-up-delay-2 mt-8 flex flex-wrap items-center justify-center gap-3.5">
              <a
                href="#rfq"
                className="metallic-sheen qaswa-blue-gradient inline-flex items-center gap-2 rounded-xl px-6 py-3.5 text-sm font-bold text-white shadow-md shadow-[#2E6FA3]/20 transition hover:-translate-y-0.5 hover:brightness-105"
              >
                {t('hero.ctaQuote')}
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              </a>
              <a
                href="#applications"
                className="silver-surface inline-flex items-center gap-2 rounded-xl border border-[#CBD6E2] px-6 py-3.5 text-sm font-bold text-[#1E4E79] transition hover:-translate-y-0.5 hover:border-[#79B3DB]"
              >
                {t('hero.ctaExplore')}
              </a>
            </div>
          </div>

          <div className="animate-fade-up-delay-3 mt-12">
            <div className="silver-gradient rounded-3xl p-[2px] shadow-2xl shadow-[#2E6FA3]/12">
              <div className="relative overflow-hidden rounded-[22px] bg-[#102740]">
                <img
                  src="/images/workshop-hero.jpg"
                  alt="Qaswa Fabrications AORE CNC Laser and SENFENG Bending Workshop"
                  className="aspect-[16/9] w-full object-cover"
                />
                <div className="animate-laser-scan pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#79B3DB] to-transparent shadow-[0_0_14px_#79B3DB]" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Services — CNC & Bending Only */}
      <section id="services" className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <div className="font-mono-tech text-xs font-bold uppercase tracking-widest text-[#4F94C4]">
              {t('services.kicker')}
            </div>
            <h2 className="mt-1.5 text-3xl font-extrabold tracking-tight text-[#112336]">
              {t('services.heading')}
            </h2>
          </div>
          <div className="silver-bar h-1 w-28 rounded-full" />
        </div>

        <div className="mt-10 grid gap-8 md:grid-cols-2">
          <div className="silver-card group overflow-hidden rounded-3xl transition duration-300 hover:-translate-y-1 hover:border-[#79B3DB]">
            <div className="overflow-hidden">
              <img
                src="/images/aore-laser.jpg"
                alt="AORE CNC Fiber Laser Cutting"
                className="aspect-[16/10] w-full object-cover transition duration-500 group-hover:scale-105"
              />
            </div>
            <div className="p-7">
              <div className="flex items-center justify-between">
                <span className="font-mono-tech text-xs font-bold uppercase tracking-wider text-[#2E6FA3]">
                  01 // CNC LASER
                </span>
                <span className="silver-surface rounded-full border border-[#DCE5EE] px-3 py-0.5 font-mono-tech text-[11px] font-semibold text-[#475D73]">
                  AORE · CypCut
                </span>
              </div>
              <h3 className="mt-3 text-xl font-extrabold text-[#112336]">
                {t('services.cncTitle')}
              </h3>
              <p className="mt-2 text-sm text-[#586D82]">{t('services.cncDesc')}</p>
            </div>
          </div>

          <div className="silver-card group overflow-hidden rounded-3xl transition duration-300 hover:-translate-y-1 hover:border-[#79B3DB]">
            <div className="overflow-hidden">
              <img
                src="/images/senfeng-bending.jpg"
                alt="SENFENG BDE16032 CNC Hydraulic Bending"
                className="aspect-[16/10] w-full object-cover transition duration-500 group-hover:scale-105"
              />
            </div>
            <div className="p-7">
              <div className="flex items-center justify-between">
                <span className="font-mono-tech text-xs font-bold uppercase tracking-wider text-[#2E6FA3]">
                  02 // HYDRAULIC BENDING
                </span>
                <span className="silver-surface rounded-full border border-[#DCE5EE] px-3 py-0.5 font-mono-tech text-[11px] font-semibold text-[#475D73]">
                  SENFENG · 160T / 3.2m
                </span>
              </div>
              <h3 className="mt-3 text-xl font-extrabold text-[#112336]">
                {t('services.bendTitle')}
              </h3>
              <p className="mt-2 text-sm text-[#586D82]">{t('services.bendDesc')}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Architectural Applications */}
      <section id="applications" className="silver-surface border-y border-[#E5ECF3] py-20">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <div className="font-mono-tech text-xs font-bold uppercase tracking-widest text-[#4F94C4]">
                {t('apps.kicker')}
              </div>
              <h2 className="mt-1.5 text-3xl font-extrabold tracking-tight text-[#112336]">
                {t('apps.heading')}
              </h2>
            </div>

            <div className="flex shrink-0 flex-wrap gap-1.5">
              {APPLICATION_TABS.map((tab) => (
                <button
                  key={tab}
                  onClick={() => setSelectedApp(tab)}
                  className={`whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    selectedApp === tab
                      ? 'qaswa-blue-gradient text-white shadow-xs'
                      : 'border border-[#D4DFE9] bg-white text-[#475D73] hover:border-[#79B3DB]'
                  }`}
                >
                  {lang === 'ur' ? URDU_CAT_LABELS[tab] || tab : tab}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredProjects.map((item) => (
              <div
                key={item.id}
                className="silver-card group overflow-hidden rounded-2xl transition duration-300 hover:-translate-y-1 hover:border-[#79B3DB]"
              >
                <div className="relative overflow-hidden">
                  <img
                    src={item.image}
                    alt={item.title}
                    className="aspect-[4/3] w-full object-cover transition duration-500 group-hover:scale-105"
                  />
                  <span className="absolute top-3 start-3 rounded-full bg-white/92 px-3 py-1 font-mono-tech text-[11px] font-bold text-[#2E6FA3] shadow-xs backdrop-blur-xs">
                    {lang === 'ur' ? URDU_CAT_LABELS[item.category] || item.category : item.category}
                  </span>
                </div>
                <div className="p-5">
                  <h3 className="text-base font-extrabold text-[#112336]">{item.title}</h3>
                  <div className="mt-2 flex items-center justify-between text-xs text-[#5E7389]">
                    <span className="font-mono-tech font-semibold text-[#4F94C4]">
                      {item.serviceType}
                    </span>
                    <span className="font-mono-tech">{item.material}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Workshop Photo Gallery */}
      <section id="workshop" className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
        <div className="mb-10 flex items-end justify-between">
          <div>
            <div className="font-mono-tech text-xs font-bold uppercase tracking-widest text-[#4F94C4]">
              {t('workshop.kicker')}
            </div>
            <h2 className="mt-1.5 text-3xl font-extrabold tracking-tight text-[#112336]">
              {t('workshop.heading')}
            </h2>
          </div>
          <div className="silver-bar hidden h-1 w-28 rounded-full sm:block" />
        </div>

        <div className="grid gap-5 md:grid-cols-12">
          <div className="overflow-hidden rounded-2xl border border-[#DCE5EE] md:col-span-5 md:row-span-2">
            <img
              src="/images/senfeng-portrait.jpg"
              alt="SENFENG BDE16032 CNC Press Brake"
              className="h-full w-full object-cover transition duration-500 hover:scale-105"
            />
          </div>
          <div className="overflow-hidden rounded-2xl border border-[#DCE5EE] md:col-span-7">
            <img
              src="/images/cypcut-console.jpg"
              alt="CypCut CNC Console Operation"
              className="aspect-[16/10] h-full w-full object-cover transition duration-500 hover:scale-105"
            />
          </div>
          <div className="overflow-hidden rounded-2xl border border-[#DCE5EE] md:col-span-3">
            <img
              src="/images/bending-control.jpg"
              alt="Estun E-Touch CNC Bending Controller"
              className="aspect-[4/3] h-full w-full object-cover transition duration-500 hover:scale-105"
            />
          </div>
          <div className="overflow-hidden rounded-2xl border border-[#DCE5EE] md:col-span-4">
            <img
              src="/images/laser-operator.jpg"
              alt="CNC Laser Nesting & Architectural Panels"
              className="aspect-[4/3] h-full w-full object-cover transition duration-500 hover:scale-105"
            />
          </div>
        </div>
      </section>

      {/* Clean Minimal RFQ Section */}
      <section id="rfq" className="border-t border-[#E5ECF3] bg-[#F7FAFD] py-20">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 sm:px-8 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <div className="font-mono-tech text-xs font-bold uppercase tracking-widest text-[#4F94C4]">
              {t('rfq.kicker')}
            </div>
            <h2 className="mt-1.5 text-3xl font-extrabold tracking-tight text-[#112336]">
              {t('rfq.heading')}
            </h2>
            <p className="mt-3 text-sm text-[#586D82]">{t('rfq.subtitle')}</p>

            <div className="mt-8 space-y-4">
              <div className="flex items-center gap-3 text-sm font-semibold text-[#112336]">
                <Phone className="h-4 w-4 text-[#4F94C4]" />
                <span className="font-mono-tech">{cmsContent.phone}</span>
              </div>
              <div className="flex items-center gap-3 text-sm font-semibold text-[#112336]">
                <Mail className="h-4 w-4 text-[#4F94C4]" />
                <span className="font-mono-tech">{cmsContent.email}</span>
              </div>
              <div className="flex items-center gap-3 text-sm font-medium text-[#546A80]">
                <MapPin className="h-4 w-4 shrink-0 text-[#4F94C4]" />
                <span>{cmsContent.address}</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <form onSubmit={handleSubmit} className="silver-card rounded-2xl p-6 sm:p-8">
              {submitted && (
                <div className="mb-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  {t('rfq.sent')}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder={lang === 'ur' ? 'آپ کا نام *' : 'Your Name *'}
                  className="w-full rounded-xl border border-[#D4DFE9] bg-[#FAFBFD] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:bg-white focus:outline-none"
                />
                <input
                  required
                  value={form.company}
                  onChange={(e) => setForm({ ...form, company: e.target.value })}
                  placeholder={lang === 'ur' ? 'کمپنی / پروجیکٹ *' : 'Company / Project *'}
                  className="w-full rounded-xl border border-[#D4DFE9] bg-[#FAFBFD] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:bg-white focus:outline-none"
                />
                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder={lang === 'ur' ? 'ای میل *' : 'Email Address *'}
                  className="w-full rounded-xl border border-[#D4DFE9] bg-[#FAFBFD] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:bg-white focus:outline-none"
                />
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder={lang === 'ur' ? 'فون / واٹس ایپ' : 'Phone / WhatsApp'}
                  className="w-full rounded-xl border border-[#D4DFE9] bg-[#FAFBFD] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:bg-white focus:outline-none"
                />
                <select
                  value={form.service}
                  onChange={(e) => setForm({ ...form, service: e.target.value })}
                  className="w-full rounded-xl border border-[#D4DFE9] bg-[#FAFBFD] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:bg-white focus:outline-none"
                >
                  <option value="Facade CNC">{lang === 'ur' ? 'فساڈ سی این سی' : 'Facade CNC'}</option>
                  <option value="Doors">{lang === 'ur' ? 'دروازے' : 'Doors'}</option>
                  <option value="Windows">{lang === 'ur' ? 'کھڑکیاں' : 'Windows'}</option>
                  <option value="Railings">{lang === 'ur' ? 'ریلنگز' : 'Railings'}</option>
                  <option value="Grills">{lang === 'ur' ? 'گرلز' : 'Grills'}</option>
                  <option value="CNC Bending Only">
                    {lang === 'ur' ? 'صرف سی این سی بینڈنگ' : 'CNC Bending Only'}
                  </option>
                </select>
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[#79B3DB] bg-[#F2F8FC] px-3.5 py-2.5 text-xs font-bold text-[#2E6FA3] transition hover:bg-[#E3F0F9]">
                  <FileUp className="h-4 w-4 shrink-0" />
                  <span className="truncate">{form.attachmentName || t('rfq.attach')}</span>
                  <input
                    type="file"
                    className="hidden"
                    accept=".dxf,.dwg,.pdf,.jpg,.png,.step,.stp"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setAttachedFile(f);
                      setForm({ ...form, attachmentName: f?.name || '' });
                    }}
                  />
                </label>
              </div>

              <textarea
                rows={3}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder={
                  lang === 'ur'
                    ? 'شیٹ گیج، پیمائش، یا مقدار درج کریں...'
                    : 'Sheet gauge, dimensions, or quantity...'
                }
                className="mt-4 w-full rounded-xl border border-[#D4DFE9] bg-[#FAFBFD] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:bg-white focus:outline-none"
              />

              <button
                type="submit"
                className="metallic-sheen qaswa-blue-gradient mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold text-white shadow-sm transition hover:brightness-105"
              >
                {t('rfq.submit')}
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              </button>
            </form>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#E5ECF3] bg-white py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 sm:flex-row sm:px-8">
          <img
            src="/qaswa-logo.png"
            alt="Qaswa Fabrications"
            className="h-8 w-auto object-contain"
          />
          <span className="text-xs text-[#6E8296]">
            © {new Date().getFullYear()} {t('footer.copy')}
          </span>
          <button
            onClick={onEnterLogin}
            className="font-mono-tech text-xs font-bold text-[#2E6FA3] hover:underline"
          >
            {t('nav.staffLogin')} →
          </button>
        </div>
      </footer>
    </div>
  );
};
