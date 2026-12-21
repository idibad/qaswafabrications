<?php
declare(strict_types=1);

// ============================================================================
// QASWA FABRICATIONS — HOSTINGER PHP 8.3 + SQLITE (WAL) CORE ENGINE
// Data, Vault & Secrets stored securely OUTSIDE public_html in ~/qaswa_data/
// ============================================================================

function qaswa_data_dir(): string {
    $home = getenv('HOME');
    if (!$home || !is_dir($home)) {
        // Fallback: resolve 3 levels up from ~/domains/<domain>/public_html/api/lib
        $home = dirname(__DIR__, 4);
    }
    $dir = rtrim($home, '/\\') . '/qaswa_data';
    if (!is_dir($dir)) {
        mkdir($dir, 0700, true);
    }
    foreach (['storage', 'audit-logs'] as $sub) {
        $p = $dir . '/' . $sub;
        if (!is_dir($p)) {
            mkdir($p, 0700, true);
        }
    }
    return $dir;
}

function qaswa_secrets(): array {
    static $cached = null;
    if ($cached !== null) return $cached;

    $file = qaswa_data_dir() . '/secrets.json';
    if (file_exists($file)) {
        $data = json_decode((string)file_get_contents($file), true);
        if (is_array($data) && !empty($data['jwt_secret']) && !empty($data['bridge_token'])) {
            $cached = $data;
            return $cached;
        }
    }
    $cached = [
        'jwt_secret' => bin2hex(random_bytes(48)),
        'bridge_token' => 'qaswa-aore-laser-bridge-token-2026',
        'created_at' => gmdate('c'),
    ];
    file_put_contents($file, json_encode($cached, JSON_PRETTY_PRINT), LOCK_EX);
    @chmod($file, 0600);
    return $cached;
}

function now_stamp(bool $withSeconds = false): string {
    return gmdate($withSeconds ? 'Y-m-d H:i:s' : 'Y-m-d H:i');
}

function make_id(string $prefix = 'id'): string {
    return $prefix . '_' . bin2hex(random_bytes(8));
}

function json_response(mixed $data, int $code = 200): never {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function read_json_body(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') return [];
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function get_header(string $name): string {
    $key = 'HTTP_' . strtoupper(str_replace('-', '_', $name));
    if (!empty($_SERVER[$key])) return trim((string)$_SERVER[$key]);
    if (strtolower($name) === 'authorization') {
        if (!empty($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
            return trim((string)$_SERVER['REDIRECT_HTTP_AUTHORIZATION']);
        }
        if (function_exists('apache_request_headers')) {
            $hdrs = apache_request_headers();
            foreach ($hdrs as $k => $v) {
                if (strtolower($k) === 'authorization') return trim((string)$v);
            }
        }
    }
    return '';
}

function client_ip(): string {
    $xff = get_header('x-forwarded-for');
    if ($xff !== '') {
        $parts = explode(',', $xff);
        return trim($parts[0]);
    }
    return (string)($_SERVER['REMOTE_ADDR'] ?? 'unknown');
}

function client_ua(): string {
    return substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 180);
}

// ============================================================================
// HS256 JWT SIGN / VERIFY (STANDARD RFC 7519, ZERO DEPENDENCIES)
// ============================================================================
function b64url_encode(string $data): string {
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function b64url_decode(string $data): string {
    $pad = strlen($data) % 4;
    if ($pad > 0) $data .= str_repeat('=', 4 - $pad);
    return (string)base64_decode(strtr($data, '-_', '+/'));
}

function jwt_sign(array $payload, int $ttlSeconds = 43200): string {
    $secret = qaswa_secrets()['jwt_secret'];
    $header = b64url_encode((string)json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
    $payload['iat'] = time();
    $payload['exp'] = time() + $ttlSeconds;
    $body = b64url_encode((string)json_encode($payload));
    $sig = b64url_encode(hash_hmac('sha256', "$header.$body", $secret, true));
    return "$header.$body.$sig";
}

function jwt_verify(string $token): ?array {
    $parts = explode('.', $token);
    if (count($parts) !== 3) return null;
    [$header, $body, $sig] = $parts;
    $secret = qaswa_secrets()['jwt_secret'];
    $expected = b64url_encode(hash_hmac('sha256', "$header.$body", $secret, true));
    if (!hash_equals($expected, $sig)) return null;
    $payload = json_decode(b64url_decode($body), true);
    if (!is_array($payload)) return null;
    if (isset($payload['exp']) && time() > (int)$payload['exp']) return null;
    return $payload;
}

// ============================================================================
// PDO SQLITE (WAL MODE) + AUTO-SCHEMA + INITIAL SEED
// ============================================================================
function db(): PDO {
    static $pdo = null;
    if ($pdo !== null) return $pdo;

    $dbPath = qaswa_data_dir() . '/qaswa.sqlite';
    $pdo = new PDO('sqlite:' . $dbPath, null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $pdo->exec('PRAGMA journal_mode = WAL;');
    $pdo->exec('PRAGMA synchronous = NORMAL;');
    $pdo->exec('PRAGMA foreign_keys = ON;');
    $pdo->exec('PRAGMA busy_timeout = 5000;');

    init_schema_and_seed($pdo);
    return $pdo;
}

function create_sample_cad_file(string $filename, string $jobTitle): array {
    $storageDir = qaswa_data_dir() . '/storage';
    $content = implode("\n", [
        '0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1015', '999',
        "Qaswa Fabrications CAD File — $jobTitle",
        '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES',
        '0', 'LINE', '8', '0', '10', '0.0', '20', '0.0', '11', '1200.0', '21', '2400.0',
        '0', 'ENDSEC', '0', 'EOF', ''
    ]);
    $fullPath = $storageDir . '/' . $filename;
    if (!file_exists($fullPath)) {
        file_put_contents($fullPath, $content);
    }
    $hash = hash('sha256', $content);
    return [
        'storagePath' => $fullPath,
        'checksum' => "sha256:$hash",
        'sizeKb' => max(1, (int)ceil(strlen($content) / 1024)),
    ];
}

function init_schema_and_seed(PDO $pdo): void {
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            full_name TEXT NOT NULL,
            title TEXT NOT NULL,
            role TEXT NOT NULL,
            is_active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS basic_rates (
            id TEXT PRIMARY KEY,
            material TEXT NOT NULL,
            gauge TEXT NOT NULL,
            machine_work TEXT NOT NULL,
            rate_per_foot REAL NOT NULL,
            updated_at TEXT NOT NULL,
            deleted_at TEXT
        );

        CREATE TABLE IF NOT EXISTS invoices (
            id TEXT PRIMARY KEY,
            doc_type TEXT NOT NULL DEFAULT 'Invoice',
            invoice_number TEXT UNIQUE NOT NULL,
            provisional_number TEXT,
            client_name TEXT NOT NULL,
            client_company TEXT NOT NULL,
            client_tax_id TEXT NOT NULL DEFAULT '',
            issue_date TEXT NOT NULL,
            due_date TEXT NOT NULL,
            adjustment_amount REAL NOT NULL DEFAULT 0,
            adjustment_note TEXT,
            tax_rate_pct REAL NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS invoice_items (
            id TEXT PRIMARY KEY,
            invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
            description TEXT NOT NULL,
            material TEXT NOT NULL,
            gauge TEXT NOT NULL,
            process TEXT NOT NULL,
            qty REAL NOT NULL,
            unit TEXT NOT NULL DEFAULT 'rft',
            unit_price REAL NOT NULL
        );

        CREATE TABLE IF NOT EXISTS payments (
            id TEXT PRIMARY KEY,
            invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
            amount REAL NOT NULL,
            method TEXT NOT NULL,
            reference TEXT NOT NULL,
            date TEXT NOT NULL,
            recorded_by TEXT NOT NULL,
            confirmation_status TEXT NOT NULL DEFAULT 'PENDING',
            confirmed_by TEXT,
            confirmed_at TEXT,
            idempotency_key TEXT UNIQUE,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS documents (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            filename TEXT NOT NULL,
            extension TEXT NOT NULL,
            category TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Approved',
            storage_path TEXT,
            linked_client TEXT,
            linked_invoice_id TEXT,
            linked_staff TEXT,
            size_kb INTEGER NOT NULL DEFAULT 1,
            checksum TEXT NOT NULL,
            uploaded_by TEXT NOT NULL,
            uploaded_at TEXT NOT NULL,
            pinned_offline INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS laser_machines (
            id TEXT PRIMARY KEY,
            code TEXT UNIQUE NOT NULL,
            name TEXT UNIQUE NOT NULL,
            power_kw TEXT NOT NULL DEFAULT '3 kW',
            bed_size TEXT NOT NULL DEFAULT '3000 × 1500 mm',
            is_active INTEGER NOT NULL DEFAULT 1,
            usb_storage_enabled INTEGER NOT NULL DEFAULT 0,
            usb_updated_by TEXT,
            usb_updated_at TEXT,
            usb_reason TEXT,
            usb_enforced_state TEXT NOT NULL DEFAULT 'UNKNOWN',
            usb_last_ack_at TEXT,
            usb_last_error TEXT,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS cypcut_jobs (
            id TEXT PRIMARY KEY,
            job_code TEXT UNIQUE NOT NULL,
            machine_id TEXT,
            machine_name TEXT NOT NULL DEFAULT 'AORE Fiber Laser #1 (CypCutE)',
            document_id TEXT NOT NULL REFERENCES documents(id),
            filename TEXT NOT NULL,
            checksum TEXT NOT NULL,
            invoice_id TEXT NOT NULL REFERENCES invoices(id),
            client_company TEXT NOT NULL,
            material TEXT NOT NULL,
            thickness_mm REAL NOT NULL DEFAULT 3.0,
            quantity INTEGER NOT NULL DEFAULT 1,
            release_status TEXT NOT NULL DEFAULT 'PAYMENT_HOLD',
            production_status TEXT NOT NULL DEFAULT 'Queued',
            folder_state TEXT NOT NULL DEFAULT 'Not Transferred',
            released_by TEXT,
            released_at TEXT,
            override_reason TEXT,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS staff (
            id TEXT PRIMARY KEY,
            code TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            designation TEXT NOT NULL,
            department TEXT NOT NULL,
            shift TEXT NOT NULL,
            phone TEXT NOT NULL DEFAULT '',
            skills_json TEXT NOT NULL DEFAULT '[]',
            status TEXT NOT NULL DEFAULT 'Active',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS cms_settings (
            id TEXT PRIMARY KEY,
            hero_title TEXT NOT NULL,
            hero_subtitle TEXT NOT NULL,
            laser_spec TEXT NOT NULL,
            brake_spec TEXT NOT NULL,
            phone TEXT NOT NULL,
            email TEXT NOT NULL,
            address TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS cms_projects (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            category TEXT NOT NULL,
            service_type TEXT NOT NULL,
            material TEXT NOT NULL,
            image TEXT NOT NULL,
            published INTEGER NOT NULL DEFAULT 1
        );

        CREATE TABLE IF NOT EXISTS inquiries (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            company TEXT NOT NULL,
            email TEXT NOT NULL,
            phone TEXT NOT NULL DEFAULT '',
            service TEXT NOT NULL DEFAULT 'Facade CNC',
            material TEXT NOT NULL DEFAULT 'Mild Steel',
            thickness TEXT NOT NULL DEFAULT '3.0 mm',
            quantity TEXT NOT NULL DEFAULT '1',
            attachment_name TEXT,
            notes TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'New',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
            id TEXT PRIMARY KEY,
            seq INTEGER NOT NULL DEFAULT 0,
            timestamp TEXT NOT NULL,
            category TEXT NOT NULL DEFAULT 'SYSTEM',
            event_code TEXT NOT NULL DEFAULT 'GENERAL',
            actor TEXT NOT NULL,
            actor_id TEXT,
            actor_email TEXT,
            role TEXT NOT NULL,
            action TEXT NOT NULL,
            target TEXT NOT NULL,
            entity_type TEXT,
            entity_id TEXT,
            amount_pkr REAL,
            before_state TEXT,
            after_state TEXT,
            ip_address TEXT,
            user_agent TEXT,
            severity TEXT NOT NULL DEFAULT 'info',
            prev_hash TEXT,
            entry_hash TEXT,
            created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_audit_cat ON audit_logs(category, created_at);
        CREATE INDEX IF NOT EXISTS idx_audit_seq ON audit_logs(seq);
    ");

    // Seed 5 simple role accounts if users table is empty
    if ((int)$pdo->query("SELECT COUNT(*) FROM users")->fetchColumn() === 0) {
        $hash = password_hash('Qaswa@2026!', PASSWORD_BCRYPT);
        $now = gmdate('c');
        $seedUsers = [
            ['usr_superadmin', 'superadmin@qaswafabrications.com', 'Super Admin', 'Managing Director', 'SUPER_ADMIN'],
            ['usr_admin', 'admin@qaswafabrications.com', 'Admin', 'Operations Admin', 'ADMIN'],
            ['usr_accountant', 'accountant@qaswafabrications.com', 'Accountant', 'Senior Accountant', 'ACCOUNTANT'],
            ['usr_designer', 'designer@qaswafabrications.com', 'Designer', 'CAD / Nesting Designer', 'DESIGNER'],
            ['usr_operator', 'operator@qaswafabrications.com', 'Machine Operator', 'AORE Laser & Bending Operator', 'MACHINE_OPERATOR'],
        ];
        $stmt = $pdo->prepare("INSERT INTO users (id, email, password_hash, full_name, title, role, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)");
        foreach ($seedUsers as $u) {
            $stmt->execute([$u[0], $u[1], $hash, $u[2], $u[3], $u[4], $now]);
        }
    }

    // Seed Basic Rates
    if ((int)$pdo->query("SELECT COUNT(*) FROM basic_rates")->fetchColumn() === 0) {
        $rates = [
            ['Mild Steel (MS)', '16G (1.6 mm)', 'CNC Cutting', 180],
            ['Mild Steel (MS)', '16G (1.6 mm)', 'CNC Bending', 95],
            ['Mild Steel (MS)', '14G (2.0 mm)', 'CNC Cutting', 240],
            ['Mild Steel (MS)', '14G (2.0 mm)', 'CNC Bending', 120],
            ['Mild Steel (MS)', '10G (3.0 mm)', 'CNC Cutting', 350],
            ['Mild Steel (MS)', '10G (3.0 mm)', 'CNC Bending', 165],
            ['Stainless Steel (SS 304)', '16G (1.6 mm)', 'CNC Cutting', 320],
            ['Stainless Steel (SS 304)', '14G (2.0 mm)', 'CNC Cutting', 420],
            ['Galvanized Iron (GI)', '18G (1.2 mm)', 'CNC Bending', 85],
            ['Aluminum', '14G (2.0 mm)', 'CNC Cutting', 290],
        ];
        $stmt = $pdo->prepare("INSERT INTO basic_rates (id, material, gauge, machine_work, rate_per_foot, updated_at) VALUES (?, ?, ?, ?, ?, ?)");
        foreach ($rates as $i => $r) {
            $stmt->execute(['rate_' . ($i + 1), $r[0], $r[1], $r[2], $r[3], '2026-12-01']);
        }
    }

    // Seed CMS
    if ((int)$pdo->query("SELECT COUNT(*) FROM cms_settings")->fetchColumn() === 0) {
        $pdo->prepare("INSERT INTO cms_settings (id, hero_title, hero_subtitle, laser_spec, brake_spec, phone, email, address) VALUES ('main', ?, ?, ?, ?, ?, ?, ?)")
            ->execute([
                'Precision CNC Cutting & Sheet Metal Bending',
                'Architectural doors, windows, railings, grills, and custom facade CNC fabricated in-house.',
                'AORE Fiber Laser · CypCut Precision Profiling',
                'SENFENG BDE16032 · 160T / 3200 mm Press Brake',
                '+92 300 555 0194',
                'info@qaswafabrications.com',
                'Plot 42-B, Industrial Fabrication Estate',
            ]);
    }

    if ((int)$pdo->query("SELECT COUNT(*) FROM cms_projects")->fetchColumn() === 0) {
        $projects = [
            ['proj_1', 'Architectural CNC Doors', 'Doors', 'CNC Cutting', '2.0 – 4.0 mm MS / SS', '/images/app-doors.jpg'],
            ['proj_2', 'Precision Window Frames & Screens', 'Windows', 'CNC Bending', '1.6 – 3.0 mm CRCA / GI', '/images/app-windows.jpg'],
            ['proj_3', 'Staircase & Balcony Railings', 'Railings', 'CNC Cutting', '3.0 – 6.0 mm MS / SS 304', '/images/app-railings.jpg'],
            ['proj_4', 'Decorative Security Grills', 'Grills', 'CNC Cutting', '2.0 – 5.0 mm Mild Steel', '/images/app-grills.jpg'],
            ['proj_5', 'Perforated Facade CNC Panels', 'Facade CNC', 'CNC Bending', '2.0 – 3.0 mm Aluminum / MS', '/images/app-facade.jpg'],
        ];
        $stmt = $pdo->prepare("INSERT INTO cms_projects (id, title, category, service_type, material, image, published) VALUES (?, ?, ?, ?, ?, ?, 1)");
        foreach ($projects as $p) $stmt->execute($p);
    }

    // Seed Staff
    if ((int)$pdo->query("SELECT COUNT(*) FROM staff")->fetchColumn() === 0) {
        $now = gmdate('c');
        $staff = [
            ['stf_1', 'QF-001', 'Kamran Ali', 'AORE Laser Operator', 'CNC Laser', 'Day Shift', '+92 301 221 9084', ['CypCut', 'AORE Laser'], 'Active'],
            ['stf_2', 'QF-002', 'Nadeem Hussain', 'Press Brake Operator', 'Bending Bay', 'Day Shift', '+92 302 884 1132', ['SENFENG BDE16032', 'Estun E-Touch'], 'Active'],
            ['stf_3', 'QF-003', 'Faisal Javed', 'CAD / Nesting Designer', 'CNC Laser', 'Day Shift', '+92 315 674 3319', ['AutoCAD DXF', 'CypNest'], 'Active'],
            ['stf_4', 'QF-004', 'Sana Farooq', 'Senior Accountant', 'Admin & Accounts', 'Day Shift', '+92 331 904 4521', ['Invoicing', 'Receivables'], 'Active'],
            ['stf_5', 'QF-005', 'Waqas Mahmood', 'Bending Assistant', 'Bending Bay', 'Night Shift', '+92 345 219 0041', ['Sheet Bending', 'Tooling'], 'On Leave'],
        ];
        $stmt = $pdo->prepare("INSERT INTO staff (id, code, name, designation, department, shift, phone, skills_json, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
        foreach ($staff as $s) {
            $stmt->execute([$s[0], $s[1], $s[2], $s[3], $s[4], $s[5], $s[6], json_encode($s[7]), $s[8], $now]);
        }
    }

    // Seed Sample Invoices, Documents & CypCut Jobs
    if ((int)$pdo->query("SELECT COUNT(*) FROM invoices")->fetchColumn() === 0) {
        $now = gmdate('c');
        $pdo->prepare("INSERT INTO invoices (id, doc_type, invoice_number, client_name, client_company, client_tax_id, issue_date, due_date, adjustment_amount, tax_rate_pct, created_at) VALUES (?, 'Invoice', ?, ?, ?, ?, ?, ?, 0, 0, ?)")
            ->execute(['inv_1', 'QF-2026-0146', 'Salman Tariq', 'Horizon Villas & Developers', 'NTN-4219884-1', '2026-12-01', '2026-12-15', $now]);
        $pdo->prepare("INSERT INTO invoice_items (id, invoice_id, description, material, gauge, process, qty, unit, unit_price) VALUES (?, 'inv_1', ?, 'Mild Steel (MS)', '10G (3.0 mm)', ?, ?, 'rft', ?)")
            ->execute(['li_1', 'CNC Designer Doors — Profiling', 'CNC Cutting', 580, 350]);
        $pdo->prepare("INSERT INTO invoice_items (id, invoice_id, description, material, gauge, process, qty, unit, unit_price) VALUES (?, 'inv_1', ?, 'Mild Steel (MS)', '10G (3.0 mm)', ?, ?, 'rft', ?)")
            ->execute(['li_2', 'Door Frame Hydraulic Bending (SENFENG)', 'CNC Bending', 360, 165]);
        $pdo->prepare("INSERT INTO payments (id, invoice_id, amount, method, reference, date, recorded_by, confirmation_status, confirmed_by, confirmed_at, created_at) VALUES ('pay_1', 'inv_1', 195000, 'Bank Transfer', 'IBFT-9928410', '2026-12-02', 'Accountant', 'CONFIRMED', 'Super Admin', '2026-12-02 14:20', ?)")
            ->execute([$now]);

        $pdo->prepare("INSERT INTO invoices (id, doc_type, invoice_number, client_name, client_company, client_tax_id, issue_date, due_date, adjustment_amount, tax_rate_pct, created_at) VALUES (?, 'Invoice', ?, ?, ?, ?, ?, ?, 0, 0, ?)")
            ->execute(['inv_2', 'QF-2026-0147', 'Kashif Raza', 'Crescent Commercial Plaza', 'NTN-3301928-7', '2026-12-05', '2026-12-19', $now]);
        $pdo->prepare("INSERT INTO invoice_items (id, invoice_id, description, material, gauge, process, qty, unit, unit_price) VALUES (?, 'inv_2', ?, 'Mild Steel (MS)', '10G (3.0 mm)', ?, ?, 'rft', ?)")
            ->execute(['li_3', 'Architectural Facade CNC Panels', 'CNC Cutting', 640, 350]);
        $pdo->prepare("INSERT INTO invoice_items (id, invoice_id, description, material, gauge, process, qty, unit, unit_price) VALUES (?, 'inv_2', ?, 'Mild Steel (MS)', '10G (3.0 mm)', ?, ?, 'rft', ?)")
            ->execute(['li_4', '4-Side Return Flange Bending', 'CNC Bending', 260, 165]);
        $pdo->prepare("INSERT INTO payments (id, invoice_id, amount, method, reference, date, recorded_by, confirmation_status, created_at) VALUES ('pay_2', 'inv_2', 165000, 'Bank Transfer', 'MEEZAN-774120', '2026-12-06', 'Accountant', 'PENDING', ?)")
            ->execute([$now]);

        $pdo->prepare("INSERT INTO invoices (id, doc_type, invoice_number, client_name, client_company, client_tax_id, issue_date, due_date, adjustment_amount, tax_rate_pct, created_at) VALUES (?, 'Invoice', ?, ?, ?, ?, ?, ?, 0, 0, ?)")
            ->execute(['inv_3', 'QF-2026-0148', 'Naveed Akram', 'Prime Homes Interiors', 'NTN-8821044-3', '2026-12-08', '2026-12-22', $now]);
        $pdo->prepare("INSERT INTO invoice_items (id, invoice_id, description, material, gauge, process, qty, unit, unit_price) VALUES (?, 'inv_3', ?, 'Stainless Steel (SS 304)', '14G (2.0 mm)', ?, ?, 'rft', ?)")
            ->execute(['li_5', 'Staircase Railings & Window Grills', 'CNC Cutting', 480, 420]);
        $pdo->prepare("INSERT INTO payments (id, invoice_id, amount, method, reference, date, recorded_by, confirmation_status, confirmed_by, confirmed_at, created_at) VALUES ('pay_3', 'inv_3', 65000, 'Cash', 'RCPT-00842', '2026-12-08', 'Accountant', 'CONFIRMED', 'Super Admin', '2026-12-08 10:05', ?)")
            ->execute([$now]);

        $c1 = create_sample_cad_file('JOB-0411_Doors_MS-3mm.dxf', 'Horizon CNC Main Doors');
        $c2 = create_sample_cad_file('JOB-0412_Facade_MS-3mm.dxf', 'Crescent Facade CNC');
        $c3 = create_sample_cad_file('JOB-0413_Railings_Grills_4mm.dxf', 'Prime Homes Railings & Grills');

        $dStmt = $pdo->prepare("INSERT INTO documents (id, title, filename, extension, category, status, storage_path, linked_client, linked_invoice_id, size_kb, checksum, uploaded_by, uploaded_at, pinned_offline, created_at) VALUES (?, ?, ?, 'dxf', 'Shop Drawings', 'Approved', ?, ?, ?, ?, ?, 'Designer', ?, ?, ?)");
        $dStmt->execute(['doc_1', 'Horizon CNC Main Door Nesting', 'JOB-0411_Doors_MS-3mm.dxf', $c1['storagePath'], 'Horizon Villas & Developers', 'inv_1', $c1['sizeKb'], $c1['checksum'], '2026-12-02 11:10', 1, $now]);
        $dStmt->execute(['doc_2', 'Crescent Facade CNC Elevation', 'JOB-0412_Facade_MS-3mm.dxf', $c2['storagePath'], 'Crescent Commercial Plaza', 'inv_2', $c2['sizeKb'], $c2['checksum'], '2026-12-05 17:40', 1, $now]);
        $dStmt->execute(['doc_3', 'Railings & Grills Cutting Layout', 'JOB-0413_Railings_Grills_4mm.dxf', $c3['storagePath'], 'Prime Homes Interiors', 'inv_3', $c3['sizeKb'], $c3['checksum'], '2026-12-08 09:15', 0, $now]);

        $jStmt = $pdo->prepare("INSERT INTO cypcut_jobs (id, job_code, document_id, filename, checksum, invoice_id, client_company, material, thickness_mm, quantity, release_status, production_status, folder_state, released_by, released_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
        $jStmt->execute(['job_1', 'JOB-2026-0411', 'doc_1', 'JOB-0411_Doors_MS-3mm.dxf', $c1['checksum'], 'inv_1', 'Horizon Villas & Developers', 'Mild Steel · Doors', 3.0, 14, 'RELEASED', 'Sent to CypCut', 'C:\\QaswaJobs\\Pending\\', 'Super Admin', '2026-12-02 14:20', $now]);
        $jStmt->execute(['job_2', 'JOB-2026-0412', 'doc_2', 'JOB-0412_Facade_MS-3mm.dxf', $c2['checksum'], 'inv_2', 'Crescent Commercial Plaza', 'Mild Steel · Facade CNC', 3.0, 36, 'PAYMENT_HOLD', 'Queued', 'Not Transferred', null, null, $now]);
        $jStmt->execute(['job_3', 'JOB-2026-0413', 'doc_3', 'JOB-0413_Railings_Grills_4mm.dxf', $c3['checksum'], 'inv_3', 'Prime Homes Interiors', 'Mild Steel · Railings & Grills', 4.0, 24, 'PAYMENT_HOLD', 'Queued', 'Not Transferred', null, null, $now]);
    }

    if ((int)$pdo->query("SELECT COUNT(*) FROM inquiries")->fetchColumn() === 0) {
        $pdo->prepare("INSERT INTO inquiries (id, name, company, email, phone, service, material, thickness, quantity, attachment_name, notes, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
            ->execute(['inq_1', 'Zeeshan Qureshi', 'ArcLine Builders', 'procurement@arcline.pk', '+92 321 440 8821', 'Facade CNC', '3.0 mm Mild Steel', '3.0 mm', '45 panels', 'Tower_Facade_Screen_Rev2.dxf', 'Perforated geometric elevation panels with 25mm bent return flanges.', 'New', '2026-12-10 09:42']);
    }

    // Safe schema migration for existing live SQLite DBs (add machine_id to cypcut_jobs if missing)
    $jobCols = array_column($pdo->query("PRAGMA table_info(cypcut_jobs)")->fetchAll(), 'name');
    if (!in_array('machine_id', $jobCols, true)) {
        $pdo->exec("ALTER TABLE cypcut_jobs ADD COLUMN machine_id TEXT;");
    }

    // Seed default CNC Laser Machine (USB Mass Storage LOCKED by default)
    if ((int)$pdo->query("SELECT COUNT(*) FROM laser_machines")->fetchColumn() === 0) {
        $now = gmdate('c');
        $pdo->prepare("INSERT INTO laser_machines (id, code, name, power_kw, bed_size, is_active, usb_storage_enabled, usb_updated_by, usb_updated_at, usb_reason, usb_enforced_state, created_at) VALUES (?, ?, ?, ?, ?, 1, 0, 'System Security Default', ?, 'USB flash drives blocked by default — Admin privileges required to unlock', 'UNKNOWN', ?)")
            ->execute(['laser_1', 'LASER-01', 'AORE Fiber Laser #1 (CypCutE)', '3 kW', '3000 × 1500 mm', now_stamp(), $now]);
    }
    $pdo->exec("UPDATE cypcut_jobs SET machine_id = 'laser_1', machine_name = 'AORE Fiber Laser #1 (CypCutE)' WHERE machine_id IS NULL OR machine_id = '';");

    if ((int)$pdo->query("SELECT COUNT(*) FROM audit_logs")->fetchColumn() === 0) {
        record_audit($pdo, [
            'category' => 'SYSTEM',
            'eventCode' => 'SERVER_INITIALIZED',
            'actor' => 'System',
            'role' => 'SUPER_ADMIN',
            'action' => 'Initialized Qaswa Fabrications Hostinger SQLite WAL database & SHA-256 audit chain',
            'target' => 'QASWA-DB',
            'severity' => 'success',
        ]);
    }
}

function serialize_machine_row(array $m): array {
    return [
        'id' => $m['id'],
        'code' => $m['code'],
        'name' => $m['name'],
        'powerKw' => $m['power_kw'],
        'bedSize' => $m['bed_size'],
        'isActive' => (bool)$m['is_active'],
        'usbStorageEnabled' => (bool)$m['usb_storage_enabled'],
        'usbUpdatedBy' => $m['usb_updated_by'] ?? null,
        'usbUpdatedAt' => $m['usb_updated_at'] ?? null,
        'usbReason' => $m['usb_reason'] ?? null,
        'usbEnforcedState' => $m['usb_enforced_state'] ?? 'UNKNOWN',
        'usbLastAckAt' => $m['usb_last_ack_at'] ?? null,
        'usbLastError' => $m['usb_last_error'] ?? null,
    ];
}

// ============================================================================
// AUTH & RBAC HELPERS
// ============================================================================
function require_auth(): array {
    $auth = get_header('Authorization');
    if (!preg_match('/^Bearer\s+(.+)$/i', $auth, $m)) {
        json_response(['error' => 'Unauthorized'], 401);
    }
    $payload = jwt_verify($m[1]);
    if (!$payload || empty($payload['id'])) {
        json_response(['error' => 'Unauthorized'], 401);
    }
    $stmt = db()->prepare("SELECT id, email, full_name, title, role, is_active FROM users WHERE id = ?");
    $stmt->execute([$payload['id']]);
    $u = $stmt->fetch();
    if (!$u || !(int)$u['is_active']) {
        json_response(['error' => 'Account disabled or revoked'], 401);
    }
    return [
        'id' => $u['id'],
        'email' => $u['email'],
        'fullName' => $u['full_name'],
        'title' => $u['title'],
        'role' => $u['role'],
    ];
}

function require_role(array $user, array $allowed): void {
    if (!in_array($user['role'], $allowed, true)) {
        json_response(['error' => 'Forbidden for role ' . $user['role']], 403);
    }
}

function require_bridge_token(): void {
    $token = get_header('X-Bridge-Token');
    if (!hash_equals(qaswa_secrets()['bridge_token'], $token)) {
        json_response(['error' => 'Invalid bridge token'], 401);
    }
}

// ============================================================================
// SHA-256 HASH-CHAINED AUDIT LOGGER + IMMUTABLE JSONL MIRROR
// ============================================================================
function canonicalize_json(mixed $value): string {
    if ($value === null) return 'null';
    if (!is_array($value)) return (string)json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (array_is_list($value)) {
        return '[' . implode(',', array_map('canonicalize_json', $value)) . ']';
    }
    ksort($value);
    $pairs = [];
    foreach ($value as $k => $v) {
        $pairs[] = json_encode((string)$k, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . ':' . canonicalize_json($v);
    }
    return '{' . implode(',', $pairs) . '}';
}

function compute_audit_hash(array $f): string {
    $payload = implode('|', [
        (string)$f['seq'],
        (string)$f['timestamp'],
        (string)$f['category'],
        (string)$f['eventCode'],
        (string)$f['actor'],
        (string)($f['actorId'] ?? ''),
        (string)($f['actorEmail'] ?? ''),
        (string)$f['role'],
        (string)$f['action'],
        (string)$f['target'],
        (string)($f['entityType'] ?? ''),
        (string)($f['entityId'] ?? ''),
        isset($f['amountPkr']) && $f['amountPkr'] !== null ? (string)$f['amountPkr'] : '',
        canonicalize_json($f['beforeState'] ?? null),
        canonicalize_json($f['afterState'] ?? null),
        (string)($f['ipAddress'] ?? ''),
        (string)$f['severity'],
        (string)$f['prevHash'],
    ]);
    return hash('sha256', $payload);
}

function record_audit(PDO $pdo, array $in): void {
    $last = $pdo->query("SELECT seq, entry_hash FROM audit_logs WHERE seq > 0 ORDER BY seq DESC LIMIT 1")->fetch();
    $seq = $last ? ((int)$last['seq'] + 1) : 1;
    $prevHash = $last && !empty($last['entry_hash']) ? (string)$last['entry_hash'] : 'GENESIS';
    $timestamp = now_stamp(true);
    $category = $in['category'] ?? 'SYSTEM';
    $eventCode = $in['eventCode'] ?? 'GENERAL';
    $severity = $in['severity'] ?? 'info';
    $amountPkr = isset($in['amountPkr']) && is_numeric($in['amountPkr']) ? round((float)$in['amountPkr'], 2) : null;
    $before = $in['beforeState'] ?? null;
    $after = $in['afterState'] ?? null;
    $ip = client_ip();
    $ua = client_ua();

    $entryHash = compute_audit_hash([
        'seq' => $seq,
        'timestamp' => $timestamp,
        'category' => $category,
        'eventCode' => $eventCode,
        'actor' => $in['actor'],
        'actorId' => $in['actorId'] ?? null,
        'actorEmail' => $in['actorEmail'] ?? null,
        'role' => $in['role'],
        'action' => $in['action'],
        'target' => $in['target'],
        'entityType' => $in['entityType'] ?? null,
        'entityId' => $in['entityId'] ?? null,
        'amountPkr' => $amountPkr,
        'beforeState' => $before,
        'afterState' => $after,
        'ipAddress' => $ip,
        'severity' => $severity,
        'prevHash' => $prevHash,
    ]);

    $id = make_id('aud');
    $createdAt = gmdate('c');
    $beforeJson = $before !== null ? json_encode($before, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null;
    $afterJson = $after !== null ? json_encode($after, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null;

    $stmt = $pdo->prepare("INSERT INTO audit_logs (id, seq, timestamp, category, event_code, actor, actor_id, actor_email, role, action, target, entity_type, entity_id, amount_pkr, before_state, after_state, ip_address, user_agent, severity, prev_hash, entry_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    $stmt->execute([
        $id, $seq, $timestamp, $category, $eventCode,
        $in['actor'], $in['actorId'] ?? null, $in['actorEmail'] ?? null, $in['role'],
        $in['action'], $in['target'], $in['entityType'] ?? null, $in['entityId'] ?? null,
        $amountPkr, $beforeJson, $afterJson, $ip, $ua, $severity, $prevHash, $entryHash, $createdAt,
    ]);

    $logFile = qaswa_data_dir() . '/audit-logs/qaswa-audit-' . gmdate('Y-m') . '.jsonl';
    @file_put_contents($logFile, json_encode([
        'id' => $id, 'seq' => $seq, 'timestamp' => $timestamp, 'category' => $category,
        'eventCode' => $eventCode, 'actor' => $in['actor'], 'actorEmail' => $in['actorEmail'] ?? null,
        'role' => $in['role'], 'action' => $in['action'], 'target' => $in['target'],
        'amountPkr' => $amountPkr, 'beforeState' => $before, 'afterState' => $after,
        'ipAddress' => $ip, 'severity' => $severity, 'prevHash' => $prevHash, 'entryHash' => $entryHash,
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n", FILE_APPEND | LOCK_EX);
}

function verify_audit_chain(PDO $pdo): array {
    $total = (int)$pdo->query("SELECT COUNT(*) FROM audit_logs")->fetchColumn();
    $rows = $pdo->query("SELECT * FROM audit_logs WHERE seq > 0 ORDER BY seq ASC")->fetchAll();
    $expectedPrev = 'GENESIS';
    $expectedSeq = 1;

    foreach ($rows as $row) {
        if ((int)$row['seq'] !== $expectedSeq) {
            return ['valid' => false, 'totalEntries' => $total, 'chainedEntries' => count($rows), 'brokenAtSeq' => (int)$row['seq'], 'reason' => "Sequence gap at #{$row['seq']}"];
        }
        if ((string)($row['prev_hash'] ?? '') !== $expectedPrev) {
            return ['valid' => false, 'totalEntries' => $total, 'chainedEntries' => count($rows), 'brokenAtSeq' => (int)$row['seq'], 'reason' => "Previous hash mismatch at #{$row['seq']}"];
        }
        $before = $row['before_state'] !== null ? json_decode((string)$row['before_state'], true) : null;
        $after = $row['after_state'] !== null ? json_decode((string)$row['after_state'], true) : null;
        $recomputed = compute_audit_hash([
            'seq' => (int)$row['seq'],
            'timestamp' => $row['timestamp'],
            'category' => $row['category'],
            'eventCode' => $row['event_code'],
            'actor' => $row['actor'],
            'actorId' => $row['actor_id'],
            'actorEmail' => $row['actor_email'],
            'role' => $row['role'],
            'action' => $row['action'],
            'target' => $row['target'],
            'entityType' => $row['entity_type'],
            'entityId' => $row['entity_id'],
            'amountPkr' => $row['amount_pkr'] !== null ? (float)$row['amount_pkr'] : null,
            'beforeState' => $before,
            'afterState' => $after,
            'ipAddress' => $row['ip_address'],
            'severity' => $row['severity'],
            'prevHash' => $row['prev_hash'] ?? 'GENESIS',
        ]);
        if (!hash_equals((string)$row['entry_hash'], $recomputed)) {
            return ['valid' => false, 'totalEntries' => $total, 'chainedEntries' => count($rows), 'brokenAtSeq' => (int)$row['seq'], 'reason' => "Entry tampered at #{$row['seq']} ({$row['target']})"];
        }
        $expectedPrev = (string)$row['entry_hash'];
        $expectedSeq++;
    }
    $last = end($rows);
    return [
        'valid' => true,
        'totalEntries' => $total,
        'chainedEntries' => count($rows),
        'lastSeq' => $last ? (int)$last['seq'] : 0,
        'lastHash' => $last ? $last['entry_hash'] : null,
    ];
}

// ============================================================================
// DOMAIN SERIALIZERS & 50% CYPCUT PAYMENT GATE EVALUATOR
// ============================================================================
function fetch_invoice_full(PDO $pdo, string $id): ?array {
    $stmt = $pdo->prepare("SELECT * FROM invoices WHERE id = ?");
    $stmt->execute([$id]);
    $inv = $stmt->fetch();
    if (!$inv) return null;

    $itStmt = $pdo->prepare("SELECT * FROM invoice_items WHERE invoice_id = ?");
    $itStmt->execute([$id]);
    $items = array_map(fn($it) => [
        'id' => $it['id'],
        'description' => $it['description'],
        'material' => $it['material'],
        'gauge' => $it['gauge'],
        'process' => $it['process'],
        'qty' => (float)$it['qty'],
        'unit' => $it['unit'],
        'unitPrice' => (float)$it['unit_price'],
    ], $itStmt->fetchAll());

    $pStmt = $pdo->prepare("SELECT * FROM payments WHERE invoice_id = ? ORDER BY created_at ASC");
    $pStmt->execute([$id]);
    $payments = array_map(fn($p) => [
        'id' => $p['id'],
        'amount' => (float)$p['amount'],
        'method' => $p['method'],
        'reference' => $p['reference'],
        'date' => $p['date'],
        'recordedBy' => $p['recorded_by'],
        'confirmationStatus' => $p['confirmation_status'],
        'confirmedBy' => $p['confirmed_by'] ?: null,
        'confirmedAt' => $p['confirmed_at'] ?: null,
    ], $pStmt->fetchAll());

    return [
        'id' => $inv['id'],
        'docType' => $inv['doc_type'],
        'invoiceNumber' => $inv['invoice_number'],
        'provisionalNumber' => $inv['provisional_number'] ?: null,
        'clientName' => $inv['client_name'],
        'clientCompany' => $inv['client_company'],
        'clientTaxId' => $inv['client_tax_id'],
        'issueDate' => $inv['issue_date'],
        'dueDate' => $inv['due_date'],
        'adjustmentAmount' => (float)$inv['adjustment_amount'],
        'adjustmentNote' => $inv['adjustment_note'] ?: null,
        'taxRatePct' => (float)$inv['tax_rate_pct'],
        'items' => $items,
        'payments' => $payments,
    ];
}

function compute_invoice_total(array $inv): int {
    $sub = 0.0;
    foreach ($inv['items'] as $it) $sub += ((float)$it['qty'] * (float)$it['unitPrice']);
    $adj = max(0.0, $sub + (float)($inv['adjustmentAmount'] ?? 0));
    return (int)round($adj * (1 + ((float)($inv['taxRatePct'] ?? 0) / 100)));
}

function compute_confirmed_paid(array $inv): float {
    $sum = 0.0;
    foreach ($inv['payments'] as $p) {
        if ($p['confirmationStatus'] === 'CONFIRMED') $sum += (float)$p['amount'];
    }
    return $sum;
}

function compute_confirmed_pct(array $inv): int {
    $total = compute_invoice_total($inv);
    if ($total <= 0) return 0;
    return min(100, (int)round((compute_confirmed_paid($inv) / $total) * 100));
}

function summarize_invoice(array $inv): array {
    $sub = 0.0;
    $rft = 0.0;
    foreach ($inv['items'] as $it) {
        $sub += (float)$it['qty'] * (float)$it['unitPrice'];
        $rft += (float)$it['qty'];
    }
    $total = compute_invoice_total($inv);
    $paid = compute_confirmed_paid($inv);
    return [
        'invoiceNumber' => $inv['invoiceNumber'],
        'docType' => $inv['docType'],
        'clientCompany' => $inv['clientCompany'],
        'itemCount' => count($inv['items']),
        'totalRft' => $rft,
        'subtotal' => $sub,
        'adjustmentAmount' => (float)($inv['adjustmentAmount'] ?? 0),
        'adjustmentNote' => $inv['adjustmentNote'] ?? null,
        'taxRatePct' => (float)($inv['taxRatePct'] ?? 0),
        'totalPkr' => $total,
        'confirmedPaidPkr' => $paid,
        'confirmedPct' => compute_confirmed_pct($inv),
        'balancePkr' => max(0, $total - $paid),
    ];
}

function evaluate_cypcut_gate(PDO $pdo, string $invoiceId, array $actor): array {
    $inv = fetch_invoice_full($pdo, $invoiceId);
    if (!$inv) return [];
    $pct = compute_confirmed_pct($inv);
    $paid = compute_confirmed_paid($inv);
    $total = compute_invoice_total($inv);

    $jStmt = $pdo->prepare("SELECT * FROM cypcut_jobs WHERE invoice_id = ?");
    $jStmt->execute([$invoiceId]);
    $jobs = $jStmt->fetchAll();
    $changed = [];

    foreach ($jobs as $job) {
        if ($pct >= 50 && $job['release_status'] === 'PAYMENT_HOLD') {
            $pdo->prepare("UPDATE cypcut_jobs SET release_status = 'RELEASED', production_status = 'Sent to CypCut', folder_state = 'C:\\QaswaJobs\\Pending\\', released_by = ?, released_at = ? WHERE id = ?")
                ->execute([$actor['fullName'], now_stamp(), $job['id']]);
            record_audit($pdo, [
                'category' => 'CYPCUT',
                'eventCode' => 'CYPCUT_AUTO_RELEASED',
                'actor' => $actor['fullName'],
                'actorId' => $actor['id'],
                'actorEmail' => $actor['email'],
                'role' => $actor['role'],
                'action' => "Confirmed deposit reached {$pct}% (PKR " . number_format($paid) . " / PKR " . number_format($total) . ") → Auto-Released {$job['job_code']} to CypCut",
                'target' => $job['job_code'],
                'entityType' => 'CypCutJob',
                'entityId' => $job['id'],
                'amountPkr' => $paid,
                'severity' => 'success',
            ]);
            $changed[] = $job['job_code'] . ':RELEASED';
        } elseif ($pct < 50 && $job['release_status'] === 'RELEASED' && in_array($job['production_status'], ['Queued', 'Sent to CypCut'], true)) {
            $pdo->prepare("UPDATE cypcut_jobs SET release_status = 'PAYMENT_HOLD', production_status = 'Queued', folder_state = 'C:\\QaswaJobs\\Held\\' WHERE id = ?")
                ->execute([$job['id']]);
            record_audit($pdo, [
                'category' => 'CYPCUT',
                'eventCode' => 'CYPCUT_AUTO_QUARANTINED',
                'actor' => $actor['fullName'],
                'actorId' => $actor['id'],
                'actorEmail' => $actor['email'],
                'role' => $actor['role'],
                'action' => "Confirmed deposit dropped to {$pct}% → Auto-Quarantined {$job['job_code']} to C:\\QaswaJobs\\Held\\",
                'target' => $job['job_code'],
                'entityType' => 'CypCutJob',
                'entityId' => $job['id'],
                'amountPkr' => $paid,
                'severity' => 'critical',
            ]);
            $changed[] = $job['job_code'] . ':HELD';
        }
    }
    return $changed;
}

function serialize_audit_row(array $r): array {
    return [
        'id' => $r['id'],
        'seq' => (int)$r['seq'],
        'timestamp' => $r['timestamp'],
        'category' => $r['category'],
        'eventCode' => $r['event_code'],
        'actor' => $r['actor'],
        'actorId' => $r['actor_id'],
        'actorEmail' => $r['actor_email'],
        'role' => $r['role'],
        'action' => $r['action'],
        'target' => $r['target'],
        'entityType' => $r['entity_type'],
        'entityId' => $r['entity_id'],
        'amountPkr' => $r['amount_pkr'] !== null ? (float)$r['amount_pkr'] : null,
        'beforeState' => $r['before_state'] !== null ? json_decode((string)$r['before_state'], true) : null,
        'afterState' => $r['after_state'] !== null ? json_decode((string)$r['after_state'], true) : null,
        'ipAddress' => $r['ip_address'],
        'entryHash' => $r['entry_hash'],
        'severity' => $r['severity'],
    ];
}
