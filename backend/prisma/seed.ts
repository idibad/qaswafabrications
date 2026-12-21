import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PrismaClient, UserRole } from '@prisma/client';

const prisma = new PrismaClient();
const STORAGE_DIR = path.resolve(process.cwd(), process.env.STORAGE_DIR || './storage');

function createSampleCadFile(filename: string, jobTitle: string): { storagePath: string; checksum: string; sizeKb: number } {
  fs.mkdirSync(STORAGE_DIR, { recursive: true });
  const content = [
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$ACADVER',
    '1',
    'AC1015',
    '999',
    `Qaswa Fabrications CAD File — ${jobTitle}`,
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'ENTITIES',
    '0',
    'LINE',
    '8',
    '0',
    '10',
    '0.0',
    '20',
    '0.0',
    '11',
    '1200.0',
    '21',
    '2400.0',
    '0',
    'ENDSEC',
    '0',
    'EOF',
    '',
  ].join('\n');
  const fullPath = path.join(STORAGE_DIR, filename);
  fs.writeFileSync(fullPath, content, 'utf-8');
  const hash = crypto.createHash('sha256').update(content).digest('hex');
  return {
    storagePath: fullPath,
    checksum: `sha256:${hash}`,
    sizeKb: Math.max(1, Math.ceil(Buffer.byteLength(content) / 1024)),
  };
}

async function main() {
  console.log('Seeding Qaswa Fabrications PostgreSQL database...');
  const passwordHash = await bcrypt.hash('Qaswa@2026!', 10);

  // 1. Seed Simple Role Users (role@qaswafabrications.com)
  const users: { email: string; fullName: string; title: string; role: UserRole }[] = [
    {
      email: 'superadmin@qaswafabrications.com',
      fullName: 'Super Admin',
      title: 'Managing Director',
      role: 'SUPER_ADMIN',
    },
    {
      email: 'admin@qaswafabrications.com',
      fullName: 'Admin',
      title: 'Operations Admin',
      role: 'ADMIN',
    },
    {
      email: 'accountant@qaswafabrications.com',
      fullName: 'Accountant',
      title: 'Senior Accountant',
      role: 'ACCOUNTANT',
    },
    {
      email: 'designer@qaswafabrications.com',
      fullName: 'Designer',
      title: 'CAD / Nesting Designer',
      role: 'DESIGNER',
    },
    {
      email: 'operator@qaswafabrications.com',
      fullName: 'Machine Operator',
      title: 'AORE Laser & Bending Operator',
      role: 'MACHINE_OPERATOR',
    },
  ];

  for (const u of users) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: { fullName: u.fullName, title: u.title, role: u.role },
      create: { ...u, passwordHash },
    });
  }

  // 1b. Seed CNC Laser Machines (Multi-Machine CypCut Queue)
  const laser1 = await prisma.laserMachine.upsert({
    where: { code: 'LASER-01' },
    update: {},
    create: {
      code: 'LASER-01',
      name: 'AORE Fiber Laser #1 (CypCut)',
      powerKw: '3 kW',
      bedSize: '3000 × 1500 mm',
      isActive: true,
    },
  });
  const laser2 = await prisma.laserMachine.upsert({
    where: { code: 'LASER-02' },
    update: {},
    create: {
      code: 'LASER-02',
      name: 'AORE Fiber Laser #2 (CypCut)',
      powerKw: '6 kW',
      bedSize: '3000 × 1500 mm',
      isActive: true,
    },
  });

  // 2. Seed Basic Rates if empty
  const rateCount = await prisma.basicRate.count();
  if (rateCount === 0) {
    await prisma.basicRate.createMany({
      data: [
        { material: 'Mild Steel (MS)', gauge: '16G (1.6 mm)', machineWork: 'CNC Cutting', ratePerFoot: 180, updatedAt: '2026-11-25' },
        { material: 'Mild Steel (MS)', gauge: '16G (1.6 mm)', machineWork: 'CNC Bending', ratePerFoot: 95, updatedAt: '2026-11-25' },
        { material: 'Mild Steel (MS)', gauge: '14G (2.0 mm)', machineWork: 'CNC Cutting', ratePerFoot: 240, updatedAt: '2026-11-25' },
        { material: 'Mild Steel (MS)', gauge: '14G (2.0 mm)', machineWork: 'CNC Bending', ratePerFoot: 120, updatedAt: '2026-11-25' },
        { material: 'Mild Steel (MS)', gauge: '10G (3.0 mm)', machineWork: 'CNC Cutting', ratePerFoot: 350, updatedAt: '2026-11-25' },
        { material: 'Mild Steel (MS)', gauge: '10G (3.0 mm)', machineWork: 'CNC Bending', ratePerFoot: 165, updatedAt: '2026-11-25' },
        { material: 'Stainless Steel (SS 304)', gauge: '16G (1.6 mm)', machineWork: 'CNC Cutting', ratePerFoot: 320, updatedAt: '2026-11-25' },
        { material: 'Stainless Steel (SS 304)', gauge: '14G (2.0 mm)', machineWork: 'CNC Cutting', ratePerFoot: 420, updatedAt: '2026-11-25' },
        { material: 'Galvanized Iron (GI)', gauge: '18G (1.2 mm)', machineWork: 'CNC Bending', ratePerFoot: 85, updatedAt: '2026-11-25' },
        { material: 'Aluminum', gauge: '14G (2.0 mm)', machineWork: 'CNC Cutting', ratePerFoot: 290, updatedAt: '2026-11-25' },
      ],
    });
  }

  // 3. Seed CMS Settings & Projects
  await prisma.cmsSetting.upsert({
    where: { id: 'main' },
    update: {},
    create: {
      id: 'main',
      heroTitle: 'Precision CNC Cutting & Sheet Metal Bending',
      heroSubtitle: 'Architectural doors, windows, railings, grills, and custom facade CNC fabricated in-house.',
      laserSpec: 'AORE Fiber Laser · CypCut Precision Profiling',
      brakeSpec: 'SENFENG BDE16032 · 160T / 3200 mm Press Brake',
      phone: '+92 300 555 0194',
      email: 'info@qaswafabrications.com',
      address: 'Plot 42-B, Industrial Fabrication Estate',
    },
  });

  if ((await prisma.cmsProject.count()) === 0) {
    await prisma.cmsProject.createMany({
      data: [
        { title: 'Architectural CNC Doors', category: 'Doors', serviceType: 'CNC Cutting', material: '2.0 – 4.0 mm MS / SS', image: '/images/app-doors.jpg', published: true },
        { title: 'Precision Window Frames & Screens', category: 'Windows', serviceType: 'CNC Bending', material: '1.6 – 3.0 mm CRCA / GI', image: '/images/app-windows.jpg', published: true },
        { title: 'Staircase & Balcony Railings', category: 'Railings', serviceType: 'CNC Cutting', material: '3.0 – 6.0 mm MS / SS 304', image: '/images/app-railings.jpg', published: true },
        { title: 'Decorative Security Grills', category: 'Grills', serviceType: 'CNC Cutting', material: '2.0 – 5.0 mm Mild Steel', image: '/images/app-grills.jpg', published: true },
        { title: 'Perforated Facade CNC Panels', category: 'Facade CNC', serviceType: 'CNC Bending', material: '2.0 – 3.0 mm Aluminum / MS', image: '/images/app-facade.jpg', published: true },
      ],
    });
  }

  // 4. Seed Staff
  if ((await prisma.staff.count()) === 0) {
    await prisma.staff.createMany({
      data: [
        { code: 'QF-001', name: 'Kamran Ali', designation: 'AORE Laser Operator', department: 'CNC Laser', shift: 'Day Shift', phone: '+92 301 221 9084', skills: ['CypCut', 'AORE Laser'], status: 'Active', attendanceToday: 'Present', overtimeHours: 2, monthlySalary: 95000 },
        { code: 'QF-002', name: 'Nadeem Hussain', designation: 'Press Brake Operator', department: 'Bending Bay', shift: 'Day Shift', phone: '+92 302 884 1132', skills: ['SENFENG BDE16032', 'Estun E-Touch'], status: 'Active', attendanceToday: 'Present', overtimeHours: 1.5, monthlySalary: 92000 },
        { code: 'QF-003', name: 'Faisal Javed', designation: 'CAD / Nesting Designer', department: 'CNC Laser', shift: 'Day Shift', phone: '+92 315 674 3319', skills: ['AutoCAD DXF', 'CypNest'], status: 'Active', attendanceToday: 'Late', overtimeHours: 0, monthlySalary: 110000 },
        { code: 'QF-004', name: 'Sana Farooq', designation: 'Senior Accountant', department: 'Admin & Accounts', shift: 'Day Shift', phone: '+92 331 904 4521', skills: ['Invoicing', 'Receivables'], status: 'Active', attendanceToday: 'Present', overtimeHours: 0, monthlySalary: 105000 },
        { code: 'QF-005', name: 'Waqas Mahmood', designation: 'Bending Assistant', department: 'Bending Bay', shift: 'Night Shift', phone: '+92 345 219 0041', skills: ['Sheet Bending', 'Tooling'], status: 'On Leave', attendanceToday: 'On Leave', overtimeHours: 0, monthlySalary: 78000 },
      ],
    });
  }

  // 5. Seed Invoices, Documents & CypCut Jobs with real CAD files on disk
  if ((await prisma.invoice.count()) === 0) {
    const inv1 = await prisma.invoice.create({
      data: {
        docType: 'Invoice',
        invoiceNumber: 'QF-2026-0146',
        clientName: 'Salman Tariq',
        clientCompany: 'Horizon Villas & Developers',
        clientTaxId: 'NTN-4219884-1',
        issueDate: '2026-11-24',
        dueDate: '2026-12-08',
        taxRatePct: 0,
        items: {
          create: [
            { description: 'CNC Designer Doors — Profiling', material: 'Mild Steel (MS)', gauge: '10G (3.0 mm)', process: 'CNC Cutting', qty: 580, unit: 'rft', unitPrice: 350 },
            { description: 'Door Frame Hydraulic Bending (SENFENG)', material: 'Mild Steel (MS)', gauge: '10G (3.0 mm)', process: 'CNC Bending', qty: 360, unit: 'rft', unitPrice: 165 },
          ],
        },
        payments: {
          create: [
            { amount: 195000, method: 'Bank Transfer', reference: 'IBFT-9928410', date: '2026-11-25', recordedBy: 'Sana Farooq', confirmationStatus: 'CONFIRMED', confirmedBy: 'Engr. Tariq Mehmood', confirmedAt: '2026-11-25 14:20' },
          ],
        },
      },
    });

    const inv2 = await prisma.invoice.create({
      data: {
        docType: 'Invoice',
        invoiceNumber: 'QF-2026-0147',
        clientName: 'Kashif Raza',
        clientCompany: 'Crescent Commercial Plaza',
        clientTaxId: 'NTN-3301928-7',
        issueDate: '2026-11-27',
        dueDate: '2026-12-11',
        taxRatePct: 0,
        items: {
          create: [
            { description: 'Architectural Facade CNC Panels', material: 'Mild Steel (MS)', gauge: '10G (3.0 mm)', process: 'CNC Cutting', qty: 640, unit: 'rft', unitPrice: 350 },
            { description: '4-Side Return Flange Bending', material: 'Mild Steel (MS)', gauge: '10G (3.0 mm)', process: 'CNC Bending', qty: 260, unit: 'rft', unitPrice: 165 },
          ],
        },
        payments: {
          create: [
            { amount: 165000, method: 'Bank Transfer', reference: 'MEEZAN-774120', date: '2026-11-28', recordedBy: 'Sana Farooq', confirmationStatus: 'PENDING' },
          ],
        },
      },
    });

    const inv3 = await prisma.invoice.create({
      data: {
        docType: 'Invoice',
        invoiceNumber: 'QF-2026-0148',
        clientName: 'Naveed Akram',
        clientCompany: 'Prime Homes Interiors',
        clientTaxId: 'NTN-8821044-3',
        issueDate: '2026-11-28',
        dueDate: '2026-12-12',
        taxRatePct: 0,
        items: {
          create: [
            { description: 'Staircase Railings & Window Grills', material: 'Stainless Steel (SS 304)', gauge: '14G (2.0 mm)', process: 'CNC Cutting', qty: 480, unit: 'rft', unitPrice: 420 },
          ],
        },
        payments: {
          create: [
            { amount: 65000, method: 'Cash', reference: 'RCPT-00842', date: '2026-11-28', recordedBy: 'Sana Farooq', confirmationStatus: 'CONFIRMED', confirmedBy: 'Engr. Tariq Mehmood', confirmedAt: '2026-11-28 10:05' },
          ],
        },
      },
    });

    const cad1 = createSampleCadFile('JOB-0411_Doors_MS-3mm.dxf', 'Horizon CNC Main Doors');
    const cad2 = createSampleCadFile('JOB-0412_Facade_MS-3mm.dxf', 'Crescent Facade CNC');
    const cad3 = createSampleCadFile('JOB-0413_Railings_Grills_4mm.dxf', 'Prime Homes Railings & Grills');

    const doc1 = await prisma.document.create({
      data: {
        title: 'Horizon CNC Main Door Nesting',
        filename: 'JOB-0411_Doors_MS-3mm.dxf',
        extension: 'dxf',
        category: 'Shop Drawings',
        status: 'Approved',
        storagePath: cad1.storagePath,
        linkedClient: inv1.clientCompany,
        linkedInvoiceId: inv1.id,
        sizeKb: cad1.sizeKb,
        checksum: cad1.checksum,
        uploadedBy: 'Faisal Javed',
        uploadedAt: '2026-11-25 11:10',
        pinnedOffline: true,
      },
    });

    const doc2 = await prisma.document.create({
      data: {
        title: 'Crescent Facade CNC Elevation',
        filename: 'JOB-0412_Facade_MS-3mm.dxf',
        extension: 'dxf',
        category: 'Shop Drawings',
        status: 'Approved',
        storagePath: cad2.storagePath,
        linkedClient: inv2.clientCompany,
        linkedInvoiceId: inv2.id,
        sizeKb: cad2.sizeKb,
        checksum: cad2.checksum,
        uploadedBy: 'Faisal Javed',
        uploadedAt: '2026-11-27 17:40',
        pinnedOffline: true,
      },
    });

    const doc3 = await prisma.document.create({
      data: {
        title: 'Railings & Grills Cutting Layout',
        filename: 'JOB-0413_Railings_Grills_4mm.dxf',
        extension: 'dxf',
        category: 'Shop Drawings',
        status: 'Approved',
        storagePath: cad3.storagePath,
        linkedClient: inv3.clientCompany,
        linkedInvoiceId: inv3.id,
        sizeKb: cad3.sizeKb,
        checksum: cad3.checksum,
        uploadedBy: 'Faisal Javed',
        uploadedAt: '2026-11-28 09:15',
        pinnedOffline: false,
      },
    });

    await prisma.cypCutJob.createMany({
      data: [
        {
          jobCode: 'JOB-2026-0411',
          machineId: laser1.id,
          machineName: laser1.name,
          documentId: doc1.id,
          filename: doc1.filename,
          checksum: doc1.checksum,
          invoiceId: inv1.id,
          clientCompany: inv1.clientCompany,
          material: 'Mild Steel · Doors',
          thicknessMm: 3.0,
          quantity: 14,
          releaseStatus: 'RELEASED',
          productionStatus: 'Sent to CypCut',
          folderState: 'C:\\QaswaJobs\\Pending\\',
          releasedBy: 'Engr. Tariq Mehmood',
          releasedAt: '2026-11-25 14:20',
        },
        {
          jobCode: 'JOB-2026-0412',
          machineId: laser2.id,
          machineName: laser2.name,
          documentId: doc2.id,
          filename: doc2.filename,
          checksum: doc2.checksum,
          invoiceId: inv2.id,
          clientCompany: inv2.clientCompany,
          material: 'Mild Steel · Facade CNC',
          thicknessMm: 3.0,
          quantity: 36,
          releaseStatus: 'PAYMENT_HOLD',
          productionStatus: 'Queued',
          folderState: 'Not Transferred',
        },
        {
          jobCode: 'JOB-2026-0413',
          machineId: laser1.id,
          machineName: laser1.name,
          documentId: doc3.id,
          filename: doc3.filename,
          checksum: doc3.checksum,
          invoiceId: inv3.id,
          clientCompany: inv3.clientCompany,
          material: 'Mild Steel · Railings & Grills',
          thicknessMm: 4.0,
          quantity: 24,
          releaseStatus: 'PAYMENT_HOLD',
          productionStatus: 'Queued',
          folderState: 'Not Transferred',
        },
      ],
    });
  }

  // 6. Seed Inquiries & Audit Logs
  if ((await prisma.inquiry.count()) === 0) {
    await prisma.inquiry.createMany({
      data: [
        {
          name: 'Zeeshan Qureshi',
          company: 'ArcLine Builders',
          email: 'procurement@arcline.pk',
          phone: '+92 321 440 8821',
          service: 'Facade CNC',
          material: '3.0 mm Mild Steel',
          thickness: '3.0 mm',
          quantity: '45 panels',
          attachmentName: 'Tower_Facade_Screen_Rev2.dxf',
          notes: 'Perforated geometric elevation panels with 25mm bent return flanges.',
          status: 'New',
          createdAt: '2026-11-28 09:42',
        },
        {
          name: 'Hina Siddiqui',
          company: 'Studio Form Architects',
          email: 'hina@studioform.pk',
          phone: '+92 333 912 7704',
          service: 'Railings',
          material: '4.0 mm MS',
          thickness: '4.0 mm',
          quantity: '120 rft',
          attachmentName: 'Staircase_Railing_Pattern.dxf',
          notes: 'Modern linear cut pattern for duplex residence.',
          status: 'Quoted',
          createdAt: '2026-11-27 16:15',
        },
      ],
    });
  }

  if ((await prisma.auditLog.count()) === 0) {
    await prisma.auditLog.createMany({
      data: [
        { timestamp: '2026-11-28 10:05', actor: 'Engr. Tariq Mehmood', role: 'SUPER_ADMIN', action: 'Confirmed PKR 65,000 (32% — held below 50%)', target: 'QF-2026-0148', severity: 'warning' },
        { timestamp: '2026-11-28 09:48', actor: 'Sana Farooq', role: 'ACCOUNTANT', action: 'Logged pending deposit PKR 165,000', target: 'QF-2026-0147', severity: 'info' },
        { timestamp: '2026-11-25 14:20', actor: 'Engr. Tariq Mehmood', role: 'SUPER_ADMIN', action: 'Confirmed 74% deposit → Auto-released to CypCut', target: 'JOB-2026-0411', severity: 'success' },
      ],
    });
  }

  console.log('Seed completed cleanly.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
