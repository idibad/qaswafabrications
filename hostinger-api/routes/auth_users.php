<?php
declare(strict_types=1);

function handle_auth_users_routes(string $method, string $path): bool {
    $pdo = db();

    if ($method === 'POST' && $path === '/api/auth/login') {
        $body = read_json_body();
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $password = (string)($body['password'] ?? '');
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $password === '') {
            json_response(['error' => 'Valid email and password required'], 400);
        }

        $stmt = $pdo->prepare("SELECT * FROM users WHERE email = ?");
        $stmt->execute([$email]);
        $u = $stmt->fetch();

        if (!$u || !(int)$u['is_active']) {
            record_audit($pdo, [
                'category' => 'AUTH',
                'eventCode' => 'LOGIN_FAILED',
                'actor' => $u ? $u['full_name'] : 'Unknown',
                'actorEmail' => $email,
                'role' => $u ? $u['role'] : 'MACHINE_OPERATOR',
                'action' => $u ? "Blocked login on disabled account ($email)" : "Failed login attempt for unknown email ($email)",
                'target' => $email,
                'severity' => 'warning',
            ]);
            json_response(['error' => 'Invalid credentials or account disabled'], 401);
        }

        if (!password_verify($password, (string)$u['password_hash'])) {
            record_audit($pdo, [
                'category' => 'AUTH',
                'eventCode' => 'LOGIN_FAILED',
                'actor' => $u['full_name'],
                'actorId' => $u['id'],
                'actorEmail' => $u['email'],
                'role' => $u['role'],
                'action' => "Failed login attempt (wrong password) for {$u['email']}",
                'target' => $u['email'],
                'severity' => 'warning',
            ]);
            json_response(['error' => 'Invalid credentials'], 401);
        }

        $token = jwt_sign([
            'id' => $u['id'],
            'email' => $u['email'],
            'fullName' => $u['full_name'],
            'role' => $u['role'],
        ]);

        record_audit($pdo, [
            'category' => 'AUTH',
            'eventCode' => 'LOGIN_SUCCESS',
            'actor' => $u['full_name'],
            'actorId' => $u['id'],
            'actorEmail' => $u['email'],
            'role' => $u['role'],
            'action' => "Signed in ({$u['email']})",
            'target' => 'AUTH-SESSION',
            'severity' => 'info',
        ]);

        json_response([
            'token' => $token,
            'user' => [
                'id' => $u['id'],
                'email' => $u['email'],
                'fullName' => $u['full_name'],
                'title' => $u['title'],
                'role' => $u['role'],
            ],
        ]);
    }

    if ($method === 'GET' && $path === '/api/auth/me') {
        $user = require_auth();
        json_response(['user' => $user]);
    }

    if ($method === 'POST' && $path === '/api/auth/change-password') {
        $user = require_auth();
        $body = read_json_body();
        $cur = (string)($body['currentPassword'] ?? '');
        $next = (string)($body['newPassword'] ?? '');
        if (strlen($next) < 8) {
            json_response(['error' => 'New password must be at least 8 characters'], 400);
        }
        $stmt = $pdo->prepare("SELECT password_hash FROM users WHERE id = ?");
        $stmt->execute([$user['id']]);
        $row = $stmt->fetch();
        if (!$row || !password_verify($cur, (string)$row['password_hash'])) {
            json_response(['error' => 'Current password is incorrect'], 400);
        }
        $pdo->prepare("UPDATE users SET password_hash = ? WHERE id = ?")
            ->execute([password_hash($next, PASSWORD_BCRYPT), $user['id']]);

        record_audit($pdo, [
            'category' => 'AUTH',
            'eventCode' => 'PASSWORD_CHANGED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => 'Changed own account password',
            'target' => $user['email'],
            'severity' => 'info',
        ]);
        json_response(['ok' => true]);
    }

    // USERS CRUD
    if ($method === 'GET' && $path === '/api/users') {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN']);
        $rows = $pdo->query("SELECT id, email, full_name, title, role, is_active FROM users ORDER BY created_at ASC")->fetchAll();
        json_response(array_map(fn($r) => [
            'id' => $r['id'],
            'email' => $r['email'],
            'fullName' => $r['full_name'],
            'title' => $r['title'],
            'role' => $r['role'],
            'isActive' => (bool)$r['is_active'],
        ], $rows));
    }

    if ($method === 'POST' && $path === '/api/users') {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN']);
        $body = read_json_body();
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $password = (string)($body['password'] ?? '');
        $fullName = trim((string)($body['fullName'] ?? ''));
        $title = trim((string)($body['title'] ?? 'Staff'));
        $role = (string)($body['role'] ?? 'DESIGNER');
        $validRoles = ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'DESIGNER', 'MACHINE_OPERATOR'];

        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 8 || strlen($fullName) < 2 || !in_array($role, $validRoles, true)) {
            json_response(['error' => 'Valid name, email, role, and password (min 8 chars) required'], 400);
        }

        $chk = $pdo->prepare("SELECT id FROM users WHERE email = ?");
        $chk->execute([$email]);
        if ($chk->fetch()) json_response(['error' => 'An account with this email already exists'], 409);

        $id = make_id('usr');
        $pdo->prepare("INSERT INTO users (id, email, password_hash, full_name, title, role, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)")
            ->execute([$id, $email, password_hash($password, PASSWORD_BCRYPT), $fullName, $title, $role, gmdate('c')]);

        record_audit($pdo, [
            'category' => 'USERS',
            'eventCode' => 'USER_CREATED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "Created user account $email ($role)",
            'target' => $email,
            'entityType' => 'User',
            'entityId' => $id,
            'afterState' => ['email' => $email, 'fullName' => $fullName, 'role' => $role],
            'severity' => 'success',
        ]);
        json_response(['id' => $id, 'email' => $email, 'fullName' => $fullName, 'title' => $title, 'role' => $role, 'isActive' => true], 201);
    }

    if ($method === 'PATCH' && preg_match('#^/api/users/([^/]+)/toggle$#', $path, $m)) {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN']);
        $id = $m[1];
        if ($id === $user['id']) json_response(['error' => 'Cannot disable your own Super Admin account'], 400);
        $stmt = $pdo->prepare("SELECT * FROM users WHERE id = ?");
        $stmt->execute([$id]);
        $target = $stmt->fetch();
        if (!$target) json_response(['error' => 'User not found'], 404);
        $nextActive = (int)$target['is_active'] ? 0 : 1;
        $pdo->prepare("UPDATE users SET is_active = ? WHERE id = ?")->execute([$nextActive, $id]);

        record_audit($pdo, [
            'category' => 'USERS',
            'eventCode' => 'USER_TOGGLED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => ($nextActive ? 'Activated' : 'Disabled') . " user account {$target['email']}",
            'target' => $target['email'],
            'entityType' => 'User',
            'entityId' => $id,
            'severity' => 'warning',
        ]);
        json_response([
            'id' => $id,
            'email' => $target['email'],
            'fullName' => $target['full_name'],
            'title' => $target['title'],
            'role' => $target['role'],
            'isActive' => (bool)$nextActive,
        ]);
    }

    if ($method === 'PATCH' && preg_match('#^/api/users/([^/]+)$#', $path, $m)) {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN']);
        $id = $m[1];
        $stmt = $pdo->prepare("SELECT * FROM users WHERE id = ?");
        $stmt->execute([$id]);
        $target = $stmt->fetch();
        if (!$target) json_response(['error' => 'User not found'], 404);

        $body = read_json_body();
        $email = isset($body['email']) ? strtolower(trim((string)$body['email'])) : $target['email'];
        $fullName = isset($body['fullName']) ? trim((string)$body['fullName']) : $target['full_name'];
        $title = isset($body['title']) ? trim((string)$body['title']) : $target['title'];
        $role = isset($body['role']) ? (string)$body['role'] : $target['role'];
        $isActive = isset($body['isActive']) ? ((bool)$body['isActive'] ? 1 : 0) : (int)$target['is_active'];
        $newPass = (string)($body['password'] ?? '');

        if ($id === $user['id'] && $role !== 'SUPER_ADMIN') json_response(['error' => 'Cannot change your own Super Admin role'], 400);
        if ($id === $user['id'] && !$isActive) json_response(['error' => 'Cannot disable your own Super Admin account'], 400);

        if ($email !== $target['email']) {
            $dup = $pdo->prepare("SELECT id FROM users WHERE email = ?");
            $dup->execute([$email]);
            if ($dup->fetch()) json_response(['error' => 'An account with this email already exists'], 409);
        }

        if ($newPass !== '' && strlen($newPass) < 8) {
            json_response(['error' => 'Password must be at least 8 characters'], 400);
        }

        if ($newPass !== '') {
            $pdo->prepare("UPDATE users SET email = ?, full_name = ?, title = ?, role = ?, is_active = ?, password_hash = ? WHERE id = ?")
                ->execute([$email, $fullName, $title, $role, $isActive, password_hash($newPass, PASSWORD_BCRYPT), $id]);
        } else {
            $pdo->prepare("UPDATE users SET email = ?, full_name = ?, title = ?, role = ?, is_active = ? WHERE id = ?")
                ->execute([$email, $fullName, $title, $role, $isActive, $id]);
        }

        record_audit($pdo, [
            'category' => 'USERS',
            'eventCode' => 'USER_UPDATED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "Updated user account $email ($role)",
            'target' => $email,
            'entityType' => 'User',
            'entityId' => $id,
            'beforeState' => ['email' => $target['email'], 'fullName' => $target['full_name'], 'role' => $target['role']],
            'afterState' => ['email' => $email, 'fullName' => $fullName, 'role' => $role],
            'severity' => 'info',
        ]);
        json_response(['id' => $id, 'email' => $email, 'fullName' => $fullName, 'title' => $title, 'role' => $role, 'isActive' => (bool)$isActive]);
    }

    if ($method === 'DELETE' && preg_match('#^/api/users/([^/]+)$#', $path, $m)) {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN']);
        $id = $m[1];
        if ($id === $user['id']) json_response(['error' => 'Cannot delete your own Super Admin account'], 400);
        $stmt = $pdo->prepare("SELECT * FROM users WHERE id = ?");
        $stmt->execute([$id]);
        $target = $stmt->fetch();
        if (!$target) json_response(['error' => 'User not found'], 404);
        $pdo->prepare("DELETE FROM users WHERE id = ?")->execute([$id]);

        record_audit($pdo, [
            'category' => 'USERS',
            'eventCode' => 'USER_DELETED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "Deleted user account {$target['email']} ({$target['role']})",
            'target' => $target['email'],
            'entityType' => 'User',
            'entityId' => $id,
            'beforeState' => ['email' => $target['email'], 'fullName' => $target['full_name'], 'role' => $target['role']],
            'severity' => 'warning',
        ]);
        json_response(['ok' => true, 'id' => $id]);
    }

    // ROLE-SCOPED BOOTSTRAP
    if ($method === 'GET' && $path === '/api/bootstrap') {
        $user = require_auth();
        $canFin = in_array($user['role'], ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'], true);
        $canAudit = in_array($user['role'], ['SUPER_ADMIN', 'ADMIN'], true);

        $c = $pdo->query("SELECT * FROM cms_settings WHERE id = 'main'")->fetch();
        $cmsContent = $c ? [
            'heroTitle' => $c['hero_title'],
            'heroSubtitle' => $c['hero_subtitle'],
            'laserSpec' => $c['laser_spec'],
            'brakeSpec' => $c['brake_spec'],
            'phone' => $c['phone'],
            'email' => $c['email'],
            'address' => $c['address'],
        ] : null;

        $projects = array_map(fn($p) => [
            'id' => $p['id'],
            'title' => $p['title'],
            'category' => $p['category'],
            'serviceType' => $p['service_type'],
            'material' => $p['material'],
            'image' => $p['image'],
            'published' => (bool)$p['published'],
        ], $pdo->query("SELECT * FROM cms_projects ORDER BY id ASC")->fetchAll());

        $inquiries = $user['role'] === 'MACHINE_OPERATOR' ? [] : array_map(fn($i) => [
            'id' => $i['id'],
            'name' => $i['name'],
            'company' => $i['company'],
            'email' => $i['email'],
            'phone' => $i['phone'],
            'service' => $i['service'],
            'material' => $i['material'],
            'thickness' => $i['thickness'],
            'quantity' => $i['quantity'],
            'attachmentName' => $i['attachment_name'],
            'notes' => $i['notes'],
            'status' => $i['status'],
            'createdAt' => $i['created_at'],
        ], $pdo->query("SELECT * FROM inquiries ORDER BY created_at DESC")->fetchAll());

        $staff = array_map(fn($s) => [
            'id' => $s['id'],
            'code' => $s['code'],
            'name' => $s['name'],
            'designation' => $s['designation'],
            'department' => $s['department'],
            'shift' => $s['shift'],
            'phone' => $s['phone'],
            'skills' => json_decode((string)$s['skills_json'], true) ?: [],
            'status' => $s['status'],
            'attendanceToday' => 'Present',
            'overtimeHours' => 0,
            'monthlySalary' => 0,
        ], $pdo->query("SELECT * FROM staff ORDER BY code ASC")->fetchAll());

        $docsRaw = array_map(fn($d) => [
            'id' => $d['id'],
            'title' => $d['title'],
            'filename' => $d['filename'],
            'extension' => $d['extension'],
            'category' => $d['category'],
            'status' => $d['status'],
            'linkedClient' => $d['linked_client'],
            'linkedInvoiceId' => $d['linked_invoice_id'],
            'linkedStaff' => $d['linked_staff'],
            'sizeKb' => (int)$d['size_kb'],
            'checksum' => $d['checksum'],
            'uploadedBy' => $d['uploaded_by'],
            'uploadedAt' => $d['uploaded_at'],
            'pinnedOffline' => (bool)$d['pinned_offline'],
        ], $pdo->query("SELECT * FROM documents ORDER BY created_at DESC")->fetchAll());

        $documents = $user['role'] === 'MACHINE_OPERATOR'
            ? array_values(array_filter($docsRaw, fn($d) => $d['category'] === 'Shop Drawings'))
            : ($user['role'] === 'DESIGNER'
                ? array_values(array_filter($docsRaw, fn($d) => in_array($d['category'], ['Shop Drawings', 'Client POs'], true)))
                : $docsRaw);

        $basicRates = $canFin ? array_map(fn($r) => [
            'id' => $r['id'],
            'material' => $r['material'],
            'gauge' => $r['gauge'],
            'machineWork' => $r['machine_work'],
            'ratePerFoot' => (float)$r['rate_per_foot'],
            'updatedAt' => $r['updated_at'],
        ], $pdo->query("SELECT * FROM basic_rates WHERE deleted_at IS NULL ORDER BY material ASC")->fetchAll()) : [];

        $invoices = [];
        if ($canFin) {
            foreach ($pdo->query("SELECT id FROM invoices ORDER BY created_at DESC")->fetchAll() as $row) {
                $full = fetch_invoice_full($pdo, $row['id']);
                if ($full) $invoices[] = $full;
            }
        }

        $machines = array_map('serialize_machine_row', $pdo->query("SELECT * FROM laser_machines ORDER BY code ASC")->fetchAll());

        $jobs = array_map(fn($j) => [
            'id' => $j['id'],
            'jobCode' => $j['job_code'],
            'machineId' => $j['machine_id'] ?? null,
            'machineName' => $j['machine_name'],
            'documentId' => $j['document_id'],
            'filename' => $j['filename'],
            'checksum' => $j['checksum'],
            'invoiceId' => $j['invoice_id'],
            'clientCompany' => $j['client_company'],
            'material' => $j['material'],
            'thicknessMm' => (float)$j['thickness_mm'],
            'quantity' => (int)$j['quantity'],
            'releaseStatus' => $j['release_status'],
            'productionStatus' => $j['production_status'],
            'folderState' => $j['folder_state'],
            'releasedBy' => $j['released_by'],
            'releasedAt' => $j['released_at'],
            'overrideReason' => $j['override_reason'],
        ], $pdo->query("SELECT * FROM cypcut_jobs ORDER BY created_at DESC")->fetchAll());

        $auditLogs = [];
        if ($canAudit) {
            $auditLogs = array_map('serialize_audit_row', $pdo->query("SELECT * FROM audit_logs ORDER BY seq DESC, created_at DESC LIMIT 200")->fetchAll());
        } elseif ($canFin) {
            $auditLogs = array_map('serialize_audit_row', $pdo->query("SELECT * FROM audit_logs WHERE category IN ('FINANCE','INVOICE','RATE_CARD') ORDER BY seq DESC, created_at DESC LIMIT 150")->fetchAll());
        }

        $users = $canAudit ? array_map(fn($r) => [
            'id' => $r['id'],
            'email' => $r['email'],
            'fullName' => $r['full_name'],
            'title' => $r['title'],
            'role' => $r['role'],
            'isActive' => (bool)$r['is_active'],
        ], $pdo->query("SELECT id, email, full_name, title, role, is_active FROM users ORDER BY created_at ASC")->fetchAll()) : [];

        json_response([
            'cmsContent' => $cmsContent,
            'projects' => $projects,
            'inquiries' => $inquiries,
            'staff' => $staff,
            'documents' => $documents,
            'basicRates' => $basicRates,
            'invoices' => $invoices,
            'machines' => $machines,
            'jobs' => $jobs,
            'auditLogs' => $auditLogs,
            'users' => $users,
        ]);
    }

    return false;
}
