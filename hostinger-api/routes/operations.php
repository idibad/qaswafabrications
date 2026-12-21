<?php
declare(strict_types=1);

function handle_operations_routes(string $method, string $path): bool {
    $pdo = db();

    // CYPCUT QUEUE
    if ($method === 'POST' && $path === '/api/cypcut/jobs') {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN', 'DESIGNER']);
        $b = read_json_body();
        $docStmt = $pdo->prepare("SELECT * FROM documents WHERE id = ?");
        $docStmt->execute([(string)($b['documentId'] ?? '')]);
        $doc = $docStmt->fetch();
        $inv = fetch_invoice_full($pdo, (string)($b['invoiceId'] ?? ''));
        if (!$doc || !$inv) json_response(['error' => 'Document or Invoice not found'], 404);

        $pct = compute_confirmed_pct($inv);
        $released = $pct >= 50;
        $cnt = (int)$pdo->query("SELECT COUNT(*) FROM cypcut_jobs")->fetchColumn();
        $jobCode = 'JOB-' . gmdate('Y') . '-' . str_pad((string)(411 + $cnt), 4, '0', STR_PAD_LEFT);
        $id = make_id('job');
        $machineId = !empty($b['machineId']) ? (string)$b['machineId'] : null;
        $machineRow = null;
        if ($machineId) {
            $mStmt = $pdo->prepare("SELECT * FROM laser_machines WHERE id = ?");
            $mStmt->execute([$machineId]);
            $machineRow = $mStmt->fetch();
        }
        if (!$machineRow) {
            $machineRow = $pdo->query("SELECT * FROM laser_machines WHERE is_active = 1 ORDER BY code ASC LIMIT 1")->fetch();
        }
        $resolvedMachineId = $machineRow ? $machineRow['id'] : null;
        $resolvedMachineName = $machineRow ? $machineRow['name'] : 'AORE Fiber Laser #1 (CypCutE)';

        $pdo->prepare("INSERT INTO cypcut_jobs (id, job_code, machine_id, machine_name, document_id, filename, checksum, invoice_id, client_company, material, thickness_mm, quantity, release_status, production_status, folder_state, released_by, released_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
            ->execute([
                $id, $jobCode, $resolvedMachineId, $resolvedMachineName, $doc['id'], $doc['filename'], $doc['checksum'], $inv['id'],
                $inv['clientCompany'], (string)($b['material'] ?? 'Mild Steel (Per CAD)'),
                (float)($b['thicknessMm'] ?? 3.0), (int)($b['quantity'] ?? 1),
                $released ? 'RELEASED' : 'PAYMENT_HOLD',
                $released ? 'Sent to CypCut' : 'Queued',
                $released ? 'Main Server Vault (Ready)' : 'Not Transferred',
                $released ? $user['fullName'] : null,
                $released ? now_stamp() : null,
                gmdate('c'),
            ]);

        record_audit($pdo, [
            'category' => 'CYPCUT',
            'eventCode' => 'CYPCUT_JOB_QUEUED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "Queued {$doc['filename']} as $jobCode (" . ($released ? 'RELEASED ≥50%' : 'PAYMENT_HOLD <50%') . ")",
            'target' => $jobCode,
            'severity' => $released ? 'success' : 'warning',
        ]);
        json_response(['id' => $id, 'jobCode' => $jobCode, 'releaseStatus' => $released ? 'RELEASED' : 'PAYMENT_HOLD'], 201);
    }

    if ($method === 'POST' && preg_match('#^/api/cypcut/jobs/([^/]+)/override$#', $path, $m)) {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN']);
        $id = $m[1];
        $b = read_json_body();
        $reason = trim((string)($b['reason'] ?? ''));
        if (strlen($reason) < 6) json_response(['error' => 'Reason (min 6 chars) required'], 400);

        $stmt = $pdo->prepare("SELECT * FROM cypcut_jobs WHERE id = ?");
        $stmt->execute([$id]);
        $job = $stmt->fetch();
        if (!$job) json_response(['error' => 'Job not found'], 404);

        $pdo->prepare("UPDATE cypcut_jobs SET release_status = 'OVERRIDE_RELEASED', production_status = 'Sent to CypCut', folder_state = 'C:\\QaswaJobs\\Pending\\', released_by = ?, released_at = ?, override_reason = ? WHERE id = ?")
            ->execute([$user['fullName'], now_stamp(), $reason, $id]);

        record_audit($pdo, [
            'category' => 'CYPCUT',
            'eventCode' => 'CYPCUT_OVERRIDE_RELEASED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "SUPER ADMIN OVERRIDE RELEASE: \"$reason\"",
            'target' => $job['job_code'],
            'severity' => 'critical',
        ]);
        json_response(['ok' => true, 'jobCode' => $job['job_code']]);
    }

    if ($method === 'PATCH' && preg_match('#^/api/cypcut/jobs/([^/]+)/status$#', $path, $m)) {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN', 'MACHINE_OPERATOR']);
        $id = $m[1];
        $b = read_json_body();
        $nextStatus = (string)($b['productionStatus'] ?? '');
        if (!in_array($nextStatus, ['Sent to CypCut', 'Cutting', 'Completed'], true)) {
            json_response(['error' => 'Invalid productionStatus'], 400);
        }
        $stmt = $pdo->prepare("SELECT * FROM cypcut_jobs WHERE id = ?");
        $stmt->execute([$id]);
        $job = $stmt->fetch();
        if (!$job) json_response(['error' => 'Job not found'], 404);
        if ($job['release_status'] === 'PAYMENT_HOLD') {
            json_response(['error' => 'Blocked by backend 50% Admin-Confirmed Payment Gate'], 403);
        }

        $folder = $nextStatus === 'Cutting' ? 'C:\\QaswaJobs\\InProgress\\' : ($nextStatus === 'Completed' ? 'C:\\QaswaJobs\\Completed\\' : 'C:\\QaswaJobs\\Pending\\');
        $pdo->prepare("UPDATE cypcut_jobs SET production_status = ?, folder_state = ? WHERE id = ?")
            ->execute([$nextStatus, $folder, $id]);

        record_audit($pdo, [
            'category' => 'CYPCUT',
            'eventCode' => 'CYPCUT_STATUS_CHANGED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "Updated {$job['job_code']} status → $nextStatus",
            'target' => $job['job_code'],
        ]);
        json_response(['ok' => true, 'productionStatus' => $nextStatus]);
    }

    // CNC LASER MACHINES & ADMIN-ONLY USB MASS STORAGE PORT CONTROL
    if ($method === 'GET' && $path === '/api/cypcut/machines') {
        require_auth();
        $rows = $pdo->query("SELECT * FROM laser_machines ORDER BY code ASC")->fetchAll();
        json_response(array_map('serialize_machine_row', $rows));
    }

    if ($method === 'POST' && $path === '/api/cypcut/machines') {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN']);
        $b = read_json_body();
        $code = strtoupper(trim((string)($b['code'] ?? '')));
        $name = trim((string)($b['name'] ?? ''));
        if ($code === '' || $name === '') json_response(['error' => 'Machine code and name are required'], 400);
        $chk = $pdo->prepare("SELECT id FROM laser_machines WHERE code = ? OR name = ?");
        $chk->execute([$code, $name]);
        if ($chk->fetch()) json_response(['error' => 'A laser machine with this code or name already exists'], 409);

        $id = make_id('laser');
        $powerKw = trim((string)($b['powerKw'] ?? '3 kW')) ?: '3 kW';
        $bedSize = trim((string)($b['bedSize'] ?? '3000 × 1500 mm')) ?: '3000 × 1500 mm';
        $pdo->prepare("INSERT INTO laser_machines (id, code, name, power_kw, bed_size, is_active, usb_storage_enabled, usb_updated_by, usb_updated_at, usb_reason, usb_enforced_state, created_at) VALUES (?, ?, ?, ?, ?, 1, 0, ?, ?, 'USB flash drives blocked by default', 'UNKNOWN', ?)")
            ->execute([$id, $code, $name, $powerKw, $bedSize, $user['fullName'], now_stamp(), gmdate('c')]);

        record_audit($pdo, [
            'category' => 'CYPCUT',
            'eventCode' => 'LASER_MACHINE_CREATED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "Added CNC Laser Machine $code — $name (USB Storage Locked by default)",
            'target' => $code,
            'entityType' => 'LaserMachine',
            'entityId' => $id,
            'severity' => 'success',
        ]);
        $row = $pdo->prepare("SELECT * FROM laser_machines WHERE id = ?");
        $row->execute([$id]);
        json_response(serialize_machine_row($row->fetch()), 201);
    }

    if ($method === 'PATCH' && preg_match('#^/api/cypcut/machines/([^/]+)/usb$#', $path, $m)) {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN']);
        $id = $m[1];
        $stmt = $pdo->prepare("SELECT * FROM laser_machines WHERE id = ?");
        $stmt->execute([$id]);
        $machine = $stmt->fetch();
        if (!$machine) json_response(['error' => 'Laser machine not found'], 404);

        $b = read_json_body();
        if (!array_key_exists('enabled', $b) || !is_bool($b['enabled'])) {
            json_response(['error' => 'Boolean field "enabled" is required'], 400);
        }
        $enabled = (bool)$b['enabled'];
        $reason = trim((string)($b['reason'] ?? ''));
        if ($reason === '') {
            $reason = $enabled
                ? 'Temporarily unlocked by Admin'
                : 'Locked by Admin — USB flash drives blocked on machine PC';
        }
        $prevEnabled = (bool)$machine['usb_storage_enabled'];
        $stamp = now_stamp();

        $pdo->prepare("UPDATE laser_machines SET usb_storage_enabled = ?, usb_updated_by = ?, usb_updated_at = ?, usb_reason = ? WHERE id = ?")
            ->execute([$enabled ? 1 : 0, $user['fullName'], $stamp, $reason, $id]);

        record_audit($pdo, [
            'category' => 'CYPCUT',
            'eventCode' => $enabled ? 'USB_PORT_ENABLED' : 'USB_PORT_DISABLED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => ($enabled ? 'ENABLED' : 'DISABLED') . " USB Mass Storage ports on {$machine['code']} ({$machine['name']}) — \"$reason\"",
            'target' => $machine['code'],
            'entityType' => 'LaserMachine',
            'entityId' => $id,
            'beforeState' => ['usbStorageEnabled' => $prevEnabled, 'enforcedState' => $machine['usb_enforced_state']],
            'afterState' => ['usbStorageEnabled' => $enabled, 'reason' => $reason],
            'severity' => $enabled ? 'warning' : 'success',
        ]);

        $stmt->execute([$id]);
        json_response(serialize_machine_row($stmt->fetch()));
    }

    if ($method === 'PATCH' && preg_match('#^/api/cypcut/machines/([^/]+)$#', $path, $m)) {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN']);
        $id = $m[1];
        $stmt = $pdo->prepare("SELECT * FROM laser_machines WHERE id = ?");
        $stmt->execute([$id]);
        $machine = $stmt->fetch();
        if (!$machine) json_response(['error' => 'Laser machine not found'], 404);
        $b = read_json_body();

        $code = isset($b['code']) ? strtoupper(trim((string)$b['code'])) : $machine['code'];
        $name = isset($b['name']) ? trim((string)$b['name']) : $machine['name'];
        $powerKw = isset($b['powerKw']) ? trim((string)$b['powerKw']) : $machine['power_kw'];
        $bedSize = isset($b['bedSize']) ? trim((string)$b['bedSize']) : $machine['bed_size'];
        $isActive = isset($b['isActive']) ? ((bool)$b['isActive'] ? 1 : 0) : (int)$machine['is_active'];

        $pdo->prepare("UPDATE laser_machines SET code = ?, name = ?, power_kw = ?, bed_size = ?, is_active = ? WHERE id = ?")
            ->execute([$code, $name, $powerKw, $bedSize, $isActive, $id]);
        $pdo->prepare("UPDATE cypcut_jobs SET machine_name = ? WHERE machine_id = ?")->execute([$name, $id]);

        $stmt->execute([$id]);
        json_response(serialize_machine_row($stmt->fetch()));
    }

    if ($method === 'DELETE' && preg_match('#^/api/cypcut/machines/([^/]+)$#', $path, $m)) {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN']);
        $id = $m[1];
        $cnt = (int)$pdo->query("SELECT COUNT(*) FROM laser_machines")->fetchColumn();
        if ($cnt <= 1) json_response(['error' => 'At least one laser machine must remain registered'], 400);
        $pdo->prepare("DELETE FROM laser_machines WHERE id = ?")->execute([$id]);
        json_response(['ok' => true, 'id' => $id]);
    }

    if ($method === 'PATCH' && preg_match('#^/api/cypcut/jobs/([^/]+)/machine$#', $path, $m)) {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN', 'DESIGNER', 'MACHINE_OPERATOR']);
        $b = read_json_body();
        $mStmt = $pdo->prepare("SELECT * FROM laser_machines WHERE id = ?");
        $mStmt->execute([(string)($b['machineId'] ?? '')]);
        $machine = $mStmt->fetch();
        if (!$machine) json_response(['error' => 'Laser machine not found'], 404);
        $pdo->prepare("UPDATE cypcut_jobs SET machine_id = ?, machine_name = ? WHERE id = ?")
            ->execute([$machine['id'], $machine['name'], $m[1]]);
        json_response(['ok' => true, 'machineId' => $machine['id'], 'machineName' => $machine['name']]);
    }

    // WINDOWS CYPCUT MACHINE BRIDGE (X-Bridge-Token isolated)
    if ($method === 'GET' && $path === '/api/bridge/jobs') {
        require_bridge_token();
        $machineFilter = trim((string)($_GET['machine'] ?? get_header('X-Bridge-Machine')));
        $allMachines = $pdo->query("SELECT * FROM laser_machines ORDER BY code ASC")->fetchAll();
        $matchedMachine = null;
        if ($machineFilter !== '') {
            $needle = strtolower($machineFilter);
            foreach ($allMachines as $lm) {
                if (strtolower($lm['id']) === $needle || strtolower($lm['code']) === $needle || strtolower($lm['name']) === $needle) {
                    $matchedMachine = $lm;
                    break;
                }
            }
        }
        if (!$matchedMachine && count($allMachines) > 0) {
            $matchedMachine = $allMachines[0];
        }

        $rows = $pdo->query("SELECT j.*, d.storage_path FROM cypcut_jobs j LEFT JOIN documents d ON d.id = j.document_id ORDER BY j.created_at DESC")->fetchAll();
        $released = [];
        $cleanup = [];
        $quarantine = [];
        foreach ($rows as $j) {
            $matchesThisPc = true;
            if ($machineFilter !== '' && $matchedMachine) {
                $matchesThisPc = ($j['machine_id'] === $matchedMachine['id']) || (strtolower((string)$j['machine_name']) === strtolower((string)$matchedMachine['name']));
            }
            $isReleased = in_array($j['release_status'], ['RELEASED', 'OVERRIDE_RELEASED'], true);
            $isCompleted = $j['production_status'] === 'Completed';
            if ($matchesThisPc && $isReleased && !$isCompleted) {
                $released[] = [
                    'id' => $j['id'],
                    'jobCode' => $j['job_code'],
                    'machineId' => $j['machine_id'] ?? null,
                    'machineName' => $j['machine_name'],
                    'filename' => $j['filename'],
                    'storageFilename' => !empty($j['storage_path']) ? basename((string)$j['storage_path']) : null,
                    'checksum' => $j['checksum'],
                    'productionStatus' => $j['production_status'],
                    'folderState' => $j['folder_state'],
                    'downloadPath' => '/api/bridge/files/' . $j['id'],
                ];
            } else {
                $reason = !$matchesThisPc ? 'REASSIGNED' : ($j['release_status'] === 'PAYMENT_HOLD' ? 'PAYMENT_HOLD' : 'COMPLETED');
                $cleanup[] = [
                    'id' => $j['id'],
                    'jobCode' => $j['job_code'],
                    'filename' => $j['filename'],
                    'reason' => $reason,
                ];
                if ($reason === 'PAYMENT_HOLD') {
                    $quarantine[] = ['id' => $j['id'], 'jobCode' => $j['job_code'], 'filename' => $j['filename']];
                }
            }
        }

        $usbPolicy = $matchedMachine ? [
            'machineId' => $matchedMachine['id'],
            'machineCode' => $matchedMachine['code'],
            'machineName' => $matchedMachine['name'],
            'usbStorageEnabled' => (bool)$matchedMachine['usb_storage_enabled'],
            'updatedBy' => $matchedMachine['usb_updated_by'] ?? null,
            'updatedAt' => $matchedMachine['usb_updated_at'] ?? null,
            'reason' => $matchedMachine['usb_reason'] ?? null,
        ] : null;

        json_response([
            'released' => $released,
            'cleanup' => $cleanup,
            'quarantine' => $quarantine,
            'usbPolicy' => $usbPolicy,
        ]);
    }

    if ($method === 'POST' && $path === '/api/bridge/usb/ack') {
        require_bridge_token();
        $b = read_json_body();
        $machineId = trim((string)($b['machineId'] ?? ''));
        $machineCode = strtoupper(trim((string)($b['machineCode'] ?? '')));
        $enforcedState = strtoupper(trim((string)($b['enforcedState'] ?? 'UNKNOWN')));
        if (!in_array($enforcedState, ['LOCKED', 'UNLOCKED', 'NEEDS_ADMIN', 'UNKNOWN'], true)) {
            $enforcedState = 'UNKNOWN';
        }
        $lastError = isset($b['error']) && trim((string)$b['error']) !== '' ? substr(trim((string)$b['error']), 0, 240) : null;
        $ackAt = now_stamp(true);

        if ($machineId !== '') {
            $pdo->prepare("UPDATE laser_machines SET usb_enforced_state = ?, usb_last_ack_at = ?, usb_last_error = ? WHERE id = ?")
                ->execute([$enforcedState, $ackAt, $lastError, $machineId]);
        } elseif ($machineCode !== '') {
            $pdo->prepare("UPDATE laser_machines SET usb_enforced_state = ?, usb_last_ack_at = ?, usb_last_error = ? WHERE code = ?")
                ->execute([$enforcedState, $ackAt, $lastError, $machineCode]);
        }
        json_response(['ok' => true, 'enforcedState' => $enforcedState, 'ackAt' => $ackAt]);
    }

    if ($method === 'GET' && preg_match('#^/api/bridge/files/([^/]+)$#', $path, $m)) {
        require_bridge_token();
        $stmt = $pdo->prepare("SELECT j.*, d.storage_path FROM cypcut_jobs j JOIN documents d ON d.id = j.document_id WHERE j.id = ?");
        $stmt->execute([$m[1]]);
        $job = $stmt->fetch();
        if (!$job) json_response(['error' => 'Job not found'], 404);
        if ($job['release_status'] === 'PAYMENT_HOLD') {
            json_response(['error' => 'PAYMENT_HOLD: >=50% Admin-confirmed deposit required'], 403);
        }
        if (empty($job['storage_path']) || !file_exists((string)$job['storage_path'])) {
            json_response(['error' => 'CAD file missing in server vault'], 404);
        }
        header('Content-Type: application/octet-stream');
        header('Content-Disposition: attachment; filename="' . $job['filename'] . '"');
        header('X-Checksum-SHA256: ' . $job['checksum']);
        readfile((string)$job['storage_path']);
        exit;
    }

    if ($method === 'POST' && preg_match('#^/api/bridge/jobs/([^/]+)/ack$#', $path, $m)) {
        require_bridge_token();
        $b = read_json_body();
        $folder = (string)($b['folderState'] ?? 'C:\\QaswaJobs\\Pending\\');
        if (!empty($b['productionStatus'])) {
            $pdo->prepare("UPDATE cypcut_jobs SET folder_state = ?, production_status = ? WHERE id = ?")
                ->execute([$folder, (string)$b['productionStatus'], $m[1]]);
        } else {
            $pdo->prepare("UPDATE cypcut_jobs SET folder_state = ? WHERE id = ?")->execute([$folder, $m[1]]);
        }
        json_response(['ok' => true]);
    }

    // DOCUMENTS (UPLOAD, RBAC DOWNLOAD, PIN)
    if ($method === 'POST' && $path === '/api/documents') {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'DESIGNER']);
        $isMultipart = str_contains((string)($_SERVER['CONTENT_TYPE'] ?? ''), 'multipart/form-data');
        $b = $isMultipart ? $_POST : read_json_body();

        $title = trim((string)($b['title'] ?? ''));
        if ($title === '') json_response(['error' => 'Title is required'], 400);
        $category = trim((string)($b['category'] ?? 'Shop Drawings'));
        $ext = strtolower(trim((string)($b['extension'] ?? 'dxf')));
        $filename = trim((string)($b['filename'] ?? ''));
        $linkedInvId = !empty($b['linkedInvoiceId']) ? (string)$b['linkedInvoiceId'] : null;
        $pinned = isset($b['pinnedOffline']) && ($b['pinnedOffline'] === true || $b['pinnedOffline'] === 'true');
        $storagePath = null;
        $checksum = '';
        $sizeKb = 1;

        if ($isMultipart && !empty($_FILES['file']['name']) && $_FILES['file']['error'] === UPLOAD_ERR_OK) {
            $origName = basename((string)$_FILES['file']['name']);
            $ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION)) ?: 'dxf';
            $allowed = ['dxf', 'lxds', 'nc', 'dwg', 'pdf', 'jpg', 'jpeg', 'png', 'step', 'stp'];
            if (!in_array($ext, $allowed, true)) json_response(['error' => "Unsupported extension .$ext"], 400);
            $safeName = time() . '_' . preg_replace('/[^a-zA-Z0-9._-]/', '_', $origName);
            $dest = qaswa_data_dir() . '/storage/' . $safeName;
            move_uploaded_file($_FILES['file']['tmp_name'], $dest);
            $filename = $origName;
            $storagePath = $dest;
            $checksum = 'sha256:' . hash_file('sha256', $dest);
            $sizeKb = max(1, (int)ceil(filesize($dest) / 1024));
        } else {
            $finalName = $filename !== '' ? $filename : (preg_replace('/\s+/', '_', $title) . '.' . $ext);
            $safeName = time() . '_' . preg_replace('/[^a-zA-Z0-9._-]/', '_', $finalName);
            $dest = qaswa_data_dir() . '/storage/' . $safeName;
            $placeholder = "Qaswa Fabrications Vault Record — $title\nUploaded by {$user['fullName']} at " . now_stamp() . "\n";
            file_put_contents($dest, $placeholder);
            $filename = $finalName;
            $storagePath = $dest;
            $checksum = 'sha256:' . hash('sha256', $placeholder);
            $sizeKb = max(1, (int)ceil(strlen($placeholder) / 1024));
        }

        $linkedClient = null;
        if ($linkedInvId) {
            $inv = fetch_invoice_full($pdo, $linkedInvId);
            if ($inv) $linkedClient = $inv['clientCompany'];
        }

        $id = make_id('doc');
        $uploadedAt = now_stamp();
        $pdo->prepare("INSERT INTO documents (id, title, filename, extension, category, status, storage_path, linked_client, linked_invoice_id, size_kb, checksum, uploaded_by, uploaded_at, pinned_offline, created_at) VALUES (?, ?, ?, ?, ?, 'Approved', ?, ?, ?, ?, ?, ?, ?, ?, ?)")
            ->execute([$id, $title, $filename, $ext, $category, $storagePath, $linkedClient, $linkedInvId, $sizeKb, $checksum, $user['fullName'], $uploadedAt, $pinned ? 1 : 0, gmdate('c')]);

        record_audit($pdo, [
            'category' => 'DOCUMENTS',
            'eventCode' => 'DOC_UPLOADED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "Uploaded $filename ($sizeKb KB)",
            'target' => $filename,
            'entityType' => 'Document',
            'entityId' => $id,
        ]);
        json_response(['id' => $id, 'filename' => $filename, 'sizeKb' => $sizeKb], 201);
    }

    if ($method === 'GET' && preg_match('#^/api/documents/([^/]+)/download$#', $path, $m)) {
        $user = require_auth();
        $stmt = $pdo->prepare("SELECT * FROM documents WHERE id = ?");
        $stmt->execute([$m[1]]);
        $doc = $stmt->fetch();
        if (!$doc) json_response(['error' => 'Document not found'], 404);

        if ($user['role'] === 'MACHINE_OPERATOR') {
            if ($doc['category'] !== 'Shop Drawings') {
                json_response(['error' => 'Operators can only download Shop Drawings'], 403);
            }
            $jStmt = $pdo->prepare("SELECT job_code FROM cypcut_jobs WHERE document_id = ? AND release_status = 'PAYMENT_HOLD' LIMIT 1");
            $jStmt->execute([$doc['id']]);
            if ($jStmt->fetch()) {
                json_response(['error' => 'Locked until >=50% Admin-confirmed payment is received'], 403);
            }
        }
        if (empty($doc['storage_path']) || !file_exists((string)$doc['storage_path'])) {
            json_response(['error' => 'File not found on server disk'], 404);
        }
        record_audit($pdo, [
            'category' => 'DOCUMENTS',
            'eventCode' => 'DOC_DOWNLOADED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "Downloaded {$doc['filename']} ({$doc['category']})",
            'target' => $doc['filename'],
            'entityType' => 'Document',
            'entityId' => $doc['id'],
        ]);
        header('Content-Type: application/octet-stream');
        header('Content-Disposition: attachment; filename="' . $doc['filename'] . '"');
        header('X-Checksum-SHA256: ' . $doc['checksum']);
        readfile((string)$doc['storage_path']);
        exit;
    }

    if ($method === 'PATCH' && preg_match('#^/api/documents/([^/]+)/pin$#', $path, $m)) {
        require_auth();
        $stmt = $pdo->prepare("SELECT pinned_offline FROM documents WHERE id = ?");
        $stmt->execute([$m[1]]);
        $doc = $stmt->fetch();
        if (!$doc) json_response(['error' => 'Document not found'], 404);
        $next = (int)$doc['pinned_offline'] ? 0 : 1;
        $pdo->prepare("UPDATE documents SET pinned_offline = ? WHERE id = ?")->execute([$next, $m[1]]);
        json_response(['ok' => true, 'pinnedOffline' => (bool)$next]);
    }

    // STAFF CRUD
    if ($method === 'POST' && $path === '/api/staff') {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN']);
        $b = read_json_body();
        $name = trim((string)($b['name'] ?? ''));
        if ($name === '') json_response(['error' => 'Name required'], 400);

        $maxNum = 0;
        foreach ($pdo->query("SELECT code FROM staff")->fetchAll() as $r) {
            $n = (int)preg_replace('/\D+/', '', (string)$r['code']);
            if ($n > $maxNum) $maxNum = $n;
        }
        $code = 'QF-' . str_pad((string)($maxNum + 1), 3, '0', STR_PAD_LEFT);
        $id = make_id('stf');
        $skills = is_array($b['skills'] ?? null) ? $b['skills'] : [];
        $pdo->prepare("INSERT INTO staff (id, code, name, designation, department, shift, phone, skills_json, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
            ->execute([
                $id, $code, $name,
                trim((string)($b['designation'] ?? 'Operator')),
                trim((string)($b['department'] ?? 'Bending Bay')),
                trim((string)($b['shift'] ?? 'Day Shift')),
                trim((string)($b['phone'] ?? '')),
                json_encode($skills),
                (string)($b['status'] ?? 'Active'),
                gmdate('c'),
            ]);
        record_audit($pdo, [
            'category' => 'STAFF',
            'eventCode' => 'STAFF_CREATED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "Registered employee $name",
            'target' => $code,
        ]);
        json_response(['id' => $id, 'code' => $code, 'name' => $name], 201);
    }

    if ($method === 'PATCH' && preg_match('#^/api/staff/([^/]+)$#', $path, $m)) {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN']);
        $id = $m[1];
        $stmt = $pdo->prepare("SELECT * FROM staff WHERE id = ?");
        $stmt->execute([$id]);
        $target = $stmt->fetch();
        if (!$target) json_response(['error' => 'Employee not found'], 404);
        $b = read_json_body();
        $name = trim((string)($b['name'] ?? $target['name']));
        $skills = is_array($b['skills'] ?? null) ? json_encode($b['skills']) : $target['skills_json'];
        $pdo->prepare("UPDATE staff SET name = ?, designation = ?, department = ?, shift = ?, phone = ?, skills_json = ?, status = ? WHERE id = ?")
            ->execute([
                $name,
                trim((string)($b['designation'] ?? $target['designation'])),
                trim((string)($b['department'] ?? $target['department'])),
                trim((string)($b['shift'] ?? $target['shift'])),
                trim((string)($b['phone'] ?? $target['phone'])),
                $skills,
                (string)($b['status'] ?? $target['status']),
                $id,
            ]);
        record_audit($pdo, [
            'category' => 'STAFF',
            'eventCode' => 'STAFF_UPDATED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "Updated employee $name",
            'target' => $target['code'],
        ]);
        json_response(['ok' => true, 'id' => $id]);
    }

    if ($method === 'DELETE' && preg_match('#^/api/staff/([^/]+)$#', $path, $m)) {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN']);
        $id = $m[1];
        $stmt = $pdo->prepare("SELECT * FROM staff WHERE id = ?");
        $stmt->execute([$id]);
        $target = $stmt->fetch();
        if (!$target) json_response(['error' => 'Employee not found'], 404);
        $pdo->prepare("DELETE FROM staff WHERE id = ?")->execute([$id]);
        record_audit($pdo, [
            'category' => 'STAFF',
            'eventCode' => 'STAFF_DELETED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "Deleted employee {$target['name']}",
            'target' => $target['code'],
            'severity' => 'warning',
        ]);
        json_response(['ok' => true, 'id' => $id]);
    }

    // CMS
    if ($method === 'PATCH' && $path === '/api/cms/content') {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN', 'DESIGNER']);
        $b = read_json_body();
        $pdo->prepare("UPDATE cms_settings SET hero_title = ?, hero_subtitle = ?, laser_spec = ?, brake_spec = ?, phone = ?, email = ?, address = ? WHERE id = 'main'")
            ->execute([
                (string)($b['heroTitle'] ?? ''),
                (string)($b['heroSubtitle'] ?? ''),
                (string)($b['laserSpec'] ?? ''),
                (string)($b['brakeSpec'] ?? ''),
                (string)($b['phone'] ?? ''),
                (string)($b['email'] ?? ''),
                (string)($b['address'] ?? ''),
            ]);
        record_audit($pdo, [
            'category' => 'CMS',
            'eventCode' => 'CMS_UPDATED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => 'Published Corporate Website CMS updates',
            'target' => 'WEBSITE-CMS',
            'severity' => 'success',
        ]);
        json_response(['ok' => true]);
    }

    if ($method === 'PATCH' && preg_match('#^/api/cms/projects/([^/]+)$#', $path, $m)) {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN', 'DESIGNER']);
        $stmt = $pdo->prepare("SELECT published FROM cms_projects WHERE id = ?");
        $stmt->execute([$m[1]]);
        $p = $stmt->fetch();
        if (!$p) json_response(['error' => 'Project not found'], 404);
        $next = (int)$p['published'] ? 0 : 1;
        $pdo->prepare("UPDATE cms_projects SET published = ? WHERE id = ?")->execute([$next, $m[1]]);
        json_response(['ok' => true, 'published' => (bool)$next]);
    }

    if ($method === 'POST' && preg_match('#^/api/cms/inquiries/([^/]+)/convert$#', $path, $m)) {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT']);
        $stmt = $pdo->prepare("SELECT * FROM inquiries WHERE id = ?");
        $stmt->execute([$m[1]]);
        $inq = $stmt->fetch();
        if (!$inq) json_response(['error' => 'Inquiry not found'], 404);

        $pdo->prepare("UPDATE inquiries SET status = 'Converted' WHERE id = ?")->execute([$inq['id']]);
        $rate = $pdo->query("SELECT * FROM basic_rates WHERE deleted_at IS NULL LIMIT 1")->fetch();
        $maxNum = 148;
        foreach ($pdo->query("SELECT invoice_number FROM invoices")->fetchAll() as $row) {
            $parts = explode('-', (string)$row['invoice_number']);
            $n = (int)end($parts);
            if ($n > $maxNum) $maxNum = $n;
        }
        $qNum = 'QT-' . gmdate('Y') . '-' . str_pad((string)($maxNum + 1), 4, '0', STR_PAD_LEFT);
        $invId = make_id('inv');
        $pdo->prepare("INSERT INTO invoices (id, doc_type, invoice_number, client_name, client_company, client_tax_id, issue_date, due_date, adjustment_amount, tax_rate_pct, created_at) VALUES (?, 'Quotation', ?, ?, ?, '', ?, ?, 0, 0, ?)")
            ->execute([$invId, $qNum, $inq['name'], $inq['company'], gmdate('Y-m-d'), gmdate('Y-m-d', time() + 14 * 86400), gmdate('c')]);
        $pdo->prepare("INSERT INTO invoice_items (id, invoice_id, description, material, gauge, process, qty, unit, unit_price) VALUES (?, ?, ?, ?, ?, ?, 200, 'rft', ?)")
            ->execute([make_id('li'), $invId, "{$inq['service']} ({$inq['quantity']})", $rate['material'] ?? 'Mild Steel (MS)', $rate['gauge'] ?? '10G (3.0 mm)', $rate['machine_work'] ?? 'CNC Cutting', (float)($rate['rate_per_foot'] ?? 350)]);

        record_audit($pdo, [
            'category' => 'INVOICE',
            'eventCode' => 'INQUIRY_CONVERTED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "Converted Inquiry {$inq['id']} → Quotation $qNum",
            'target' => $qNum,
            'severity' => 'success',
        ]);
        json_response(fetch_invoice_full($pdo, $invId));
    }

    // OFFLINE SYNC PUSH
    if ($method === 'POST' && $path === '/api/sync/push') {
        $user = require_auth();
        $b = read_json_body();
        $mutations = is_array($b['mutations'] ?? null) ? $b['mutations'] : [];
        record_audit($pdo, [
            'category' => 'SYNC',
            'eventCode' => 'OFFLINE_SYNC_PUSH',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => 'Synced ' . count($mutations) . ' offline mutation(s)',
            'target' => 'SYNC-ENGINE',
            'severity' => 'success',
        ]);
        json_response(['ok' => true, 'applied' => count($mutations)]);
    }

    // FORENSIC AUDIT ENDPOINTS
    if ($method === 'GET' && $path === '/api/audit-logs/verify') {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN']);
        json_response(verify_audit_chain($pdo));
    }

    if ($method === 'GET' && $path === '/api/audit-logs/export') {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT']);
        $cat = (string)($_GET['category'] ?? 'ALL');

        if ($user['role'] === 'ACCOUNTANT') {
            $rows = $pdo->query("SELECT * FROM audit_logs WHERE category IN ('FINANCE','INVOICE','RATE_CARD') ORDER BY seq DESC LIMIT 2000")->fetchAll();
        } elseif ($cat !== '' && $cat !== 'ALL') {
            $stmt = $pdo->prepare("SELECT * FROM audit_logs WHERE category = ? ORDER BY seq DESC LIMIT 2000");
            $stmt->execute([$cat]);
            $rows = $stmt->fetchAll();
        } else {
            $rows = $pdo->query("SELECT * FROM audit_logs ORDER BY seq DESC LIMIT 2000")->fetchAll();
        }

        header('Content-Type: text/csv; charset=utf-8');
        header('Content-Disposition: attachment; filename="qaswa-audit-logs-' . gmdate('Y-m-d') . '.csv"');
        $out = fopen('php://output', 'w');
        fputcsv($out, ['Seq', 'Timestamp', 'Category', 'Event Code', 'Severity', 'Actor', 'Actor Email', 'Role', 'Target', 'Amount (PKR)', 'Action', 'IP Address', 'Before State', 'After State', 'SHA-256 Entry Hash']);
        foreach ($rows as $l) {
            fputcsv($out, [
                $l['seq'], $l['timestamp'], $l['category'], $l['event_code'], $l['severity'],
                $l['actor'], $l['actor_email'] ?? '', $l['role'], $l['target'], $l['amount_pkr'] ?? '',
                $l['action'], $l['ip_address'] ?? '', $l['before_state'] ?? '', $l['after_state'] ?? '', $l['entry_hash'] ?? '',
            ]);
        }
        fclose($out);
        exit;
    }

    if ($method === 'GET' && $path === '/api/audit-logs') {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT']);
        $rows = $user['role'] === 'ACCOUNTANT'
            ? $pdo->query("SELECT * FROM audit_logs WHERE category IN ('FINANCE','INVOICE','RATE_CARD') ORDER BY seq DESC LIMIT 200")->fetchAll()
            : $pdo->query("SELECT * FROM audit_logs ORDER BY seq DESC LIMIT 200")->fetchAll();
        json_response(array_map('serialize_audit_row', $rows));
    }

    return false;
}
