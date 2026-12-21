export type UserRole =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'ACCOUNTANT'
  | 'DESIGNER'
  | 'MACHINE_OPERATOR';

export interface UserAccount {
  id: string;
  email: string;
  fullName: string;
  title: string;
  role: UserRole;
  isActive: boolean;
}

export type DashboardTab =
  | 'overview'
  | 'cypcut'
  | 'invoicing'
  | 'documents'
  | 'staff'
  | 'cms'
  | 'roles';

export interface StaffMember {
  id: string;
  code: string;
  name: string;
  designation: string;
  department: 'CNC Laser' | 'Bending Bay' | 'Admin & Accounts';
  shift: 'Day Shift' | 'Night Shift';
  phone: string;
  skills: string[];
  status: 'Active' | 'On Leave';
  attendanceToday: 'Present' | 'Late' | 'Absent' | 'On Leave';
  overtimeHours: number;
  monthlySalary: number;
  pendingSync?: boolean;
}

export interface DocumentItem {
  id: string;
  title: string;
  filename: string;
  extension: 'dxf' | 'lxds' | 'nc' | 'pdf' | 'dwg';
  category:
    | 'Shop Drawings'
    | 'Client POs'
    | 'HR Records'
    | 'Financial';
  status: 'Approved' | 'Pending Review' | 'Expiring Soon' | 'Archived';
  linkedClient?: string;
  linkedInvoiceId?: string;
  linkedStaff?: string;
  sizeKb: number;
  checksum: string;
  uploadedBy: string;
  uploadedAt: string;
  pinnedOffline: boolean;
  pendingSync?: boolean;
}

export interface BasicRate {
  id: string;
  material: string;
  gauge: string;
  machineWork: 'CNC Cutting' | 'CNC Bending';
  ratePerFoot: number;
  updatedAt: string;
  pendingSync?: boolean;
}

export interface InvoiceLineItem {
  id: string;
  description: string;
  material: string;
  gauge: string;
  process: 'CNC Cutting' | 'CNC Bending';
  qty: number; // Running feet (rft)
  unit: string;
  unitPrice: number; // Rate per running foot (PKR/rft)
}

export interface PaymentRecord {
  id: string;
  amount: number;
  method: 'Bank Transfer' | 'Cash' | 'Cheque' | 'Online';
  reference: string;
  date: string;
  recordedBy: string;
  confirmationStatus: 'PENDING' | 'CONFIRMED' | 'REVERSED';
  confirmedBy?: string;
  confirmedAt?: string;
  pendingSync?: boolean;
}

export interface Invoice {
  id: string;
  docType: 'Quotation' | 'Invoice';
  invoiceNumber: string;
  provisionalNumber?: string;
  clientName: string;
  clientCompany: string;
  clientTaxId: string;
  issueDate: string;
  dueDate: string;
  items: InvoiceLineItem[];
  adjustmentAmount?: number; // Positive (+ charge) or negative (- discount)
  adjustmentNote?: string;
  taxRatePct: number; // 0 when GST is not applied
  payments: PaymentRecord[];
  pendingSync?: boolean;
}

export interface LaserMachine {
  id: string;
  code: string;
  name: string;
  powerKw: string;
  bedSize: string;
  isActive: boolean;
  usbStorageEnabled?: boolean;
  usbUpdatedBy?: string | null;
  usbUpdatedAt?: string | null;
  usbReason?: string | null;
  usbEnforcedState?: 'LOCKED' | 'UNLOCKED' | 'NEEDS_ADMIN' | 'UNKNOWN';
  usbLastAckAt?: string | null;
  usbLastError?: string | null;
}

export interface CypCutJob {
  id: string;
  jobCode: string;
  machineId?: string | null;
  machineName: string;
  documentId: string;
  filename: string;
  checksum: string;
  invoiceId: string;
  clientCompany: string;
  material: string;
  thicknessMm: number;
  quantity: number;
  releaseStatus: 'PAYMENT_HOLD' | 'RELEASED' | 'OVERRIDE_RELEASED';
  productionStatus: 'Queued' | 'Sent to CypCut' | 'Cutting' | 'Completed';
  folderState: string;
  releasedBy?: string;
  releasedAt?: string;
  overrideReason?: string;
}

export interface CmsProject {
  id: string;
  title: string;
  category: 'Doors' | 'Windows' | 'Railings' | 'Grills' | 'Facade CNC';
  serviceType: 'CNC Cutting' | 'CNC Bending';
  material: string;
  image: string;
  published: boolean;
}

export interface WebsiteInquiry {
  id: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  service: string;
  material: string;
  thickness: string;
  quantity: string;
  attachmentName?: string;
  notes: string;
  status: 'New' | 'Reviewed' | 'Quoted' | 'Converted';
  createdAt: string;
}

export interface CmsContent {
  heroTitle: string;
  heroSubtitle: string;
  laserSpec: string;
  brakeSpec: string;
  phone: string;
  email: string;
  address: string;
}

export interface SyncQueueItem {
  id: string;
  entity: string;
  action: string;
  timestamp: string;
}

export interface AuditLogEntry {
  id: string;
  seq?: number;
  timestamp: string;
  category?: string;
  eventCode?: string;
  actor: string;
  actorId?: string | null;
  actorEmail?: string | null;
  role: UserRole;
  action: string;
  target: string;
  entityType?: string | null;
  entityId?: string | null;
  amountPkr?: number | null;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
  ipAddress?: string | null;
  entryHash?: string | null;
  severity: 'info' | 'success' | 'warning' | 'critical';
}

export function getInvoiceSubtotal(inv: Invoice): number {
  return inv.items.reduce((acc, item) => acc + item.qty * item.unitPrice, 0);
}

export function getInvoiceTotal(inv: Invoice): number {
  const subtotal = getInvoiceSubtotal(inv);
  const adjusted = Math.max(0, subtotal + (inv.adjustmentAmount || 0));
  return Math.round(adjusted * (1 + inv.taxRatePct / 100));
}

export function getInvoiceConfirmedPaid(inv: Invoice): number {
  return inv.payments
    .filter((p) => p.confirmationStatus === 'CONFIRMED')
    .reduce((acc, p) => acc + p.amount, 0);
}

export function getInvoiceRecordedPaid(inv: Invoice): number {
  return inv.payments
    .filter((p) => p.confirmationStatus !== 'REVERSED')
    .reduce((acc, p) => acc + p.amount, 0);
}

export function getInvoiceConfirmedPct(inv: Invoice): number {
  const total = getInvoiceTotal(inv);
  if (total <= 0) return 0;
  return Math.min(100, Math.round((getInvoiceConfirmedPaid(inv) / total) * 100));
}
