<?php
declare(strict_types=1);

function handle_public_routes(string $method, string $path): bool {
    $pdo = db();

    if ($method === 'GET' && $path === '/api/health') {
        json_response([
            'ok' => true,
            'service' => 'qaswa-fabrication-hostinger-api',
            'db' => 'sqlite-wal',
            'timestamp' => now_stamp(true),
        ]);
    }

    if ($method === 'GET' && $path === '/api/public/site') {
        $c = $pdo->query("SELECT * FROM cms_settings WHERE id = 'main'")->fetch();
        $cms = $c ? [
            'heroTitle' => $c['hero_title'],
            'heroSubtitle' => $c['hero_subtitle'],
            'laserSpec' => $c['laser_spec'],
            'brakeSpec' => $c['brake_spec'],
            'phone' => $c['phone'],
            'email' => $c['email'],
            'address' => $c['address'],
        ] : null;
        $projs = array_map(fn($p) => [
            'id' => $p['id'],
            'title' => $p['title'],
            'category' => $p['category'],
            'serviceType' => $p['service_type'],
            'material' => $p['material'],
            'image' => $p['image'],
            'published' => (bool)$p['published'],
        ], $pdo->query("SELECT * FROM cms_projects ORDER BY id ASC")->fetchAll());
        json_response(['cmsContent' => $cms, 'projects' => $projs]);
    }

    if ($method === 'POST' && $path === '/api/public/inquiries') {
        $isMultipart = str_contains((string)($_SERVER['CONTENT_TYPE'] ?? ''), 'multipart/form-data');
        $body = $isMultipart ? $_POST : read_json_body();
        $attachmentName = !empty($body['attachmentName']) ? (string)$body['attachmentName'] : null;

        if ($isMultipart && !empty($_FILES['file']['name']) && $_FILES['file']['error'] === UPLOAD_ERR_OK) {
            $origName = basename((string)$_FILES['file']['name']);
            $ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));
            $allowed = ['dxf', 'lxds', 'nc', 'dwg', 'pdf', 'jpg', 'jpeg', 'png', 'step', 'stp'];
            if (!in_array($ext, $allowed, true)) {
                json_response(['error' => "Unsupported file type: .$ext"], 400);
            }
            $safeName = 'rfq_' . time() . '_' . preg_replace('/[^a-zA-Z0-9._-]/', '_', $origName);
            move_uploaded_file($_FILES['file']['tmp_name'], qaswa_data_dir() . '/storage/' . $safeName);
            $attachmentName = $safeName;
        }

        $name = trim((string)($body['name'] ?? ''));
        $company = trim((string)($body['company'] ?? ''));
        $email = trim((string)($body['email'] ?? ''));
        if ($name === '' || $company === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            json_response(['error' => 'Name, company, and valid email are required'], 400);
        }

        $id = make_id('inq');
        $createdAt = now_stamp();
        $pdo->prepare("INSERT INTO inquiries (id, name, company, email, phone, service, material, thickness, quantity, attachment_name, notes, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'New', ?)")
            ->execute([
                $id, $name, $company, $email,
                trim((string)($body['phone'] ?? '')),
                trim((string)($body['service'] ?? 'Facade CNC')),
                trim((string)($body['material'] ?? 'Mild Steel')),
                trim((string)($body['thickness'] ?? '3.0 mm')),
                trim((string)($body['quantity'] ?? '1')),
                $attachmentName,
                trim((string)($body['notes'] ?? '')),
                $createdAt,
            ]);

        record_audit($pdo, [
            'category' => 'CMS',
            'eventCode' => 'PUBLIC_RFQ_RECEIVED',
            'actor' => 'Public Website',
            'role' => 'SUPER_ADMIN',
            'action' => "New Website RFQ from $company",
            'target' => $id,
            'severity' => 'info',
        ]);

        json_response([
            'id' => $id,
            'name' => $name,
            'company' => $company,
            'email' => $email,
            'phone' => trim((string)($body['phone'] ?? '')),
            'service' => trim((string)($body['service'] ?? 'Facade CNC')),
            'material' => trim((string)($body['material'] ?? 'Mild Steel')),
            'thickness' => trim((string)($body['thickness'] ?? '3.0 mm')),
            'quantity' => trim((string)($body['quantity'] ?? '1')),
            'attachmentName' => $attachmentName,
            'notes' => trim((string)($body['notes'] ?? '')),
            'status' => 'New',
            'createdAt' => $createdAt,
        ], 201);
    }

    return false;
}
