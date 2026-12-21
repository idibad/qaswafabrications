<?php
declare(strict_types=1);

function handle_finance_routes(string $method, string $path): bool {
    $pdo = db();

    // BASIC RATES
    if ($method === 'POST' && $path === '/api/rates') {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN']);
        $b = read_json_body();
        $material = trim((string)($b['material'] ?? ''));
        $gauge = trim((string)($b['gauge'] ?? ''));
        $work = (string)($b['machineWork'] ?? '');
        $rate = (float)($b['ratePerFoot'] ?? 0);
        if ($material === '' || $gauge === '' || !in_array($work, ['CNC Cutting', 'CNC Bending'], true) || $rate <= 0) {
            json_response(['error' => 'Invalid basic rate data'], 400);
        }
        $id = make_id('rate');
        $today = gmdate('Y-m-d');
        $pdo->prepare("INSERT INTO basic_rates (id, material, gauge, machine_work, rate_per_foot, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
            ->execute([$id, $material, $gauge, $work, $rate, $today]);

        record_audit($pdo, [
            'category' => 'RATE_CARD',
            'eventCode' => 'RATE_ADDED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "Added basic rate: $material $gauge $work @ PKR " . number_format($rate) . "/rft",
            'target' => 'RATE-CARD',
            'entityType' => 'BasicRate',
            'entityId' => $id,
            'amountPkr' => $rate,
            'afterState' => ['material' => $material, 'gauge' => $gauge, 'machineWork' => $work, 'ratePerFoot' => $rate],
        ]);
        json_response(['id' => $id, 'material' => $material, 'gauge' => $gauge, 'machineWork' => $work, 'ratePerFoot' => $rate, 'updatedAt' => $today], 201);
    }

    if ($method === 'PATCH' && preg_match('#^/api/rates/([^/]+)$#', $path, $m)) {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN']);
        $id = $m[1];
        $b = read_json_body();
        $rate = (float)($b['ratePerFoot'] ?? 0);
        if ($rate <= 0) json_response(['error' => 'Valid ratePerFoot required'], 400);

        $stmt = $pdo->prepare("SELECT * FROM basic_rates WHERE id = ?");
        $stmt->execute([$id]);
        $prev = $stmt->fetch();
        if (!$prev) json_response(['error' => 'Rate not found'], 404);

        $today = gmdate('Y-m-d');
        $pdo->prepare("UPDATE basic_rates SET rate_per_foot = ?, updated_at = ? WHERE id = ?")
            ->execute([$rate, $today, $id]);

        record_audit($pdo, [
            'category' => 'RATE_CARD',
            'eventCode' => 'RATE_UPDATED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "Updated basic rate {$prev['material']} {$prev['gauge']}: PKR " . number_format((float)$prev['rate_per_foot']) . " → PKR " . number_format($rate) . "/rft",
            'target' => 'RATE-CARD',
            'entityType' => 'BasicRate',
            'entityId' => $id,
            'amountPkr' => $rate,
            'beforeState' => ['ratePerFoot' => (float)$prev['rate_per_foot']],
            'afterState' => ['ratePerFoot' => $rate, 'deltaPkr' => $rate - (float)$prev['rate_per_foot']],
            'severity' => 'warning',
        ]);
        json_response(['id' => $id, 'material' => $prev['material'], 'gauge' => $prev['gauge'], 'machineWork' => $prev['machine_work'], 'ratePerFoot' => $rate, 'updatedAt' => $today]);
    }

    if ($method === 'DELETE' && preg_match('#^/api/rates/([^/]+)$#', $path, $m)) {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN']);
        $id = $m[1];
        $stmt = $pdo->prepare("SELECT * FROM basic_rates WHERE id = ?");
        $stmt->execute([$id]);
        $prev = $stmt->fetch();
        if (!$prev) json_response(['error' => 'Rate not found'], 404);
        $pdo->prepare("UPDATE basic_rates SET deleted_at = ? WHERE id = ?")->execute([gmdate('c'), $id]);

        record_audit($pdo, [
            'category' => 'RATE_CARD',
            'eventCode' => 'RATE_DELETED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "Removed basic rate: {$prev['material']} {$prev['gauge']}",
            'target' => 'RATE-CARD',
            'entityType' => 'BasicRate',
            'entityId' => $id,
            'amountPkr' => (float)$prev['rate_per_foot'],
            'severity' => 'warning',
        ]);
        json_response(['ok' => true]);
    }

    // QUOTATIONS & INVOICES
    if ($method === 'POST' && $path === '/api/invoices') {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT']);
        $b = read_json_body();
        $docType = ($b['docType'] ?? 'Quotation') === 'Invoice' ? 'Invoice' : 'Quotation';
        $company = trim((string)($b['clientCompany'] ?? ''));
        $items = is_array($b['items'] ?? null) ? $b['items'] : [];
        if ($company === '' || count($items) === 0) {
            json_response(['error' => 'Client company and at least one line item required'], 400);
        }

        $maxNum = 148;
        foreach ($pdo->query("SELECT invoice_number FROM invoices")->fetchAll() as $row) {
            $parts = explode('-', (string)$row['invoice_number']);
            $n = (int)end($parts);
            if ($n > $maxNum) $maxNum = $n;
        }
        $prefix = $docType === 'Quotation' ? 'QT' : 'QF';
        $invNum = $prefix . '-' . gmdate('Y') . '-' . str_pad((string)($maxNum + 1), 4, '0', STR_PAD_LEFT);
        $id = make_id('inv');
        $today = gmdate('Y-m-d');
        $due = gmdate('Y-m-d', time() + 14 * 86400);

        $pdo->beginTransaction();
        try {
            $pdo->prepare("INSERT INTO invoices (id, doc_type, invoice_number, provisional_number, client_name, client_company, client_tax_id, issue_date, due_date, adjustment_amount, adjustment_note, tax_rate_pct, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
                ->execute([
                    $id, $docType, $invNum, $b['provisionalNumber'] ?? null,
                    trim((string)($b['clientName'] ?? 'Procurement Desk')) ?: 'Procurement Desk',
                    $company, trim((string)($b['clientTaxId'] ?? '')),
                    $today, $due, (float)($b['adjustmentAmount'] ?? 0),
                    isset($b['adjustmentNote']) && trim((string)$b['adjustmentNote']) !== '' ? trim((string)$b['adjustmentNote']) : null,
                    (float)($b['taxRatePct'] ?? 0), gmdate('c'),
                ]);

            $itStmt = $pdo->prepare("INSERT INTO invoice_items (id, invoice_id, description, material, gauge, process, qty, unit, unit_price) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
            foreach ($items as $it) {
                $itStmt->execute([
                    make_id('li'), $id,
                    trim((string)($it['description'] ?? 'Fabrication')),
                    trim((string)($it['material'] ?? 'Mild Steel (MS)')),
                    trim((string)($it['gauge'] ?? '10G (3.0 mm)')),
                    (string)($it['process'] ?? 'CNC Cutting'),
                    (float)($it['qty'] ?? 1),
                    (string)($it['unit'] ?? 'rft'),
                    (float)($it['unitPrice'] ?? 1),
                ]);
            }
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            json_response(['error' => $e->getMessage()], 500);
        }

        $created = fetch_invoice_full($pdo, $id);
        $total = compute_invoice_total($created);
        record_audit($pdo, [
            'category' => 'INVOICE',
            'eventCode' => $docType === 'Quotation' ? 'QUOTATION_CREATED' : 'INVOICE_CREATED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "Created $docType $invNum for $company — Total PKR " . number_format($total),
            'target' => $invNum,
            'entityType' => 'Invoice',
            'entityId' => $id,
            'amountPkr' => $total,
            'afterState' => summarize_invoice($created),
        ]);
        json_response($created, 201);
    }

    if ($method === 'PATCH' && preg_match('#^/api/invoices/([^/]+)$#', $path, $m)) {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT']);
        $id = $m[1];
        $existing = fetch_invoice_full($pdo, $id);
        if (!$existing) json_response(['error' => 'Document not found'], 404);

        $b = read_json_body();
        $company = trim((string)($b['clientCompany'] ?? ''));
        $items = is_array($b['items'] ?? null) ? $b['items'] : [];
        if ($company === '' || count($items) === 0) json_response(['error' => 'Invalid invoice data'], 400);

        $beforeSummary = summarize_invoice($existing);
        $oldTotal = compute_invoice_total($existing);

        $pdo->beginTransaction();
        try {
            $pdo->prepare("UPDATE invoices SET client_company = ?, client_name = ?, client_tax_id = ?, adjustment_amount = ?, adjustment_note = ?, tax_rate_pct = ? WHERE id = ?")
                ->execute([
                    $company,
                    trim((string)($b['clientName'] ?? 'Procurement Desk')) ?: 'Procurement Desk',
                    trim((string)($b['clientTaxId'] ?? '')),
                    (float)($b['adjustmentAmount'] ?? 0),
                    isset($b['adjustmentNote']) && trim((string)$b['adjustmentNote']) !== '' ? trim((string)$b['adjustmentNote']) : null,
                    (float)($b['taxRatePct'] ?? 0),
                    $id,
                ]);
            $pdo->prepare("DELETE FROM invoice_items WHERE invoice_id = ?")->execute([$id]);
            $itStmt = $pdo->prepare("INSERT INTO invoice_items (id, invoice_id, description, material, gauge, process, qty, unit, unit_price) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
            foreach ($items as $it) {
                $itStmt->execute([
                    make_id('li'), $id,
                    trim((string)($it['description'] ?? 'Fabrication')),
                    trim((string)($it['material'] ?? 'Mild Steel (MS)')),
                    trim((string)($it['gauge'] ?? '10G (3.0 mm)')),
                    (string)($it['process'] ?? 'CNC Cutting'),
                    (float)($it['qty'] ?? 1),
                    (string)($it['unit'] ?? 'rft'),
                    (float)($it['unitPrice'] ?? 1),
                ]);
            }
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            json_response(['error' => $e->getMessage()], 500);
        }

        if ($existing['docType'] === 'Invoice') {
            evaluate_cypcut_gate($pdo, $id, $user);
        }
        $updated = fetch_invoice_full($pdo, $id);
        $newTotal = compute_invoice_total($updated);
        $delta = $newTotal - $oldTotal;

        record_audit($pdo, [
            'category' => 'INVOICE',
            'eventCode' => $updated['docType'] === 'Quotation' ? 'QUOTATION_EDITED' : 'INVOICE_EDITED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "Edited {$updated['docType']} {$updated['invoiceNumber']} ({$updated['clientCompany']}): PKR " . number_format($oldTotal) . " → PKR " . number_format($newTotal),
            'target' => $updated['invoiceNumber'],
            'entityType' => 'Invoice',
            'entityId' => $id,
            'amountPkr' => $newTotal,
            'beforeState' => $beforeSummary,
            'afterState' => array_merge(summarize_invoice($updated), ['deltaPkr' => $delta]),
            'severity' => $delta !== 0 ? 'warning' : 'info',
        ]);
        json_response($updated);
    }

    if ($method === 'DELETE' && preg_match('#^/api/invoices/([^/]+)$#', $path, $m)) {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN']);
        $id = $m[1];
        $target = fetch_invoice_full($pdo, $id);
        if (!$target) json_response(['error' => 'Document not found'], 404);

        foreach ($target['payments'] as $p) {
            if ($p['confirmationStatus'] === 'CONFIRMED') {
                json_response(['error' => 'Cannot delete an invoice with confirmed payments. Reverse payments first.'], 400);
            }
        }
        $jChk = $pdo->prepare("SELECT COUNT(*) FROM cypcut_jobs WHERE invoice_id = ?");
        $jChk->execute([$id]);
        if ((int)$jChk->fetchColumn() > 0) {
            json_response(['error' => 'Cannot delete an invoice linked to active CypCut machine jobs.'], 400);
        }

        $summary = summarize_invoice($target);
        $total = compute_invoice_total($target);
        $pdo->prepare("DELETE FROM invoices WHERE id = ?")->execute([$id]);

        record_audit($pdo, [
            'category' => 'INVOICE',
            'eventCode' => $target['docType'] === 'Quotation' ? 'QUOTATION_DELETED' : 'INVOICE_DELETED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "Deleted {$target['docType']} {$target['invoiceNumber']} ({$target['clientCompany']}) — PKR " . number_format($total),
            'target' => $target['invoiceNumber'],
            'entityType' => 'Invoice',
            'entityId' => $id,
            'amountPkr' => $total,
            'beforeState' => $summary,
            'severity' => 'critical',
        ]);
        json_response(['ok' => true, 'id' => $id]);
    }

    if ($method === 'POST' && preg_match('#^/api/invoices/([^/]+)/convert$#', $path, $m)) {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT']);
        $id = $m[1];
        $target = fetch_invoice_full($pdo, $id);
        if (!$target) json_response(['error' => 'Quotation not found'], 404);

        $official = preg_replace('/^QT-/', 'QF-', (string)$target['invoiceNumber']);
        $pdo->prepare("UPDATE invoices SET doc_type = 'Invoice', invoice_number = ? WHERE id = ?")
            ->execute([$official, $id]);

        $updated = fetch_invoice_full($pdo, $id);
        $total = compute_invoice_total($updated);
        record_audit($pdo, [
            'category' => 'INVOICE',
            'eventCode' => 'QUOTATION_CONVERTED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "Converted Quotation {$target['invoiceNumber']} → Invoice $official (PKR " . number_format($total) . ")",
            'target' => $official,
            'entityType' => 'Invoice',
            'entityId' => $id,
            'amountPkr' => $total,
            'beforeState' => ['docType' => $target['docType'], 'invoiceNumber' => $target['invoiceNumber']],
            'afterState' => ['docType' => 'Invoice', 'invoiceNumber' => $official, 'totalPkr' => $total],
            'severity' => 'success',
        ]);
        json_response($updated);
    }

    // PAYMENTS & BILL CONFIRMATIONS
    if ($method === 'POST' && preg_match('#^/api/invoices/([^/]+)/payments$#', $path, $m)) {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT']);
        $id = $m[1];
        $invBefore = fetch_invoice_full($pdo, $id);
        if (!$invBefore) json_response(['error' => 'Invoice not found'], 404);

        $b = read_json_body();
        $amount = (float)($b['amount'] ?? 0);
        if ($amount <= 0) json_response(['error' => 'Amount must be positive'], 400);

        $methodName = trim((string)($b['method'] ?? 'Bank Transfer')) ?: 'Bank Transfer';
        $ref = trim((string)($b['reference'] ?? '')) ?: ('REF-' . random_int(100000, 999999));
        $date = trim((string)($b['date'] ?? '')) ?: gmdate('Y-m-d');
        $directConfirm = !empty($b['confirmImmediately']) && in_array($user['role'], ['SUPER_ADMIN', 'ADMIN'], true);

        $beforePct = compute_confirmed_pct($invBefore);
        $beforePaid = compute_confirmed_paid($invBefore);
        $total = compute_invoice_total($invBefore);

        $payId = make_id('pay');
        $pdo->prepare("INSERT INTO payments (id, invoice_id, amount, method, reference, date, recorded_by, confirmation_status, confirmed_by, confirmed_at, idempotency_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
            ->execute([
                $payId, $id, $amount, $methodName, $ref, $date, $user['fullName'],
                $directConfirm ? 'CONFIRMED' : 'PENDING',
                $directConfirm ? $user['fullName'] : null,
                $directConfirm ? now_stamp() : null,
                $b['idempotencyKey'] ?? null,
                gmdate('c'),
            ]);

        $unlocked = $directConfirm ? evaluate_cypcut_gate($pdo, $id, $user) : [];
        $afterPaid = $directConfirm ? ($beforePaid + $amount) : $beforePaid;
        $afterPct = $total > 0 ? min(100, (int)round(($afterPaid / $total) * 100)) : 0;

        record_audit($pdo, [
            'category' => 'FINANCE',
            'eventCode' => $directConfirm ? 'PAYMENT_RECORDED_AND_CONFIRMED' : 'PAYMENT_RECORDED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => $directConfirm
                ? "Admin recorded & confirmed payment PKR " . number_format($amount) . " ($methodName · $ref) on {$invBefore['invoiceNumber']} — {$beforePct}% → {$afterPct}%"
                : "Recorded pending payment PKR " . number_format($amount) . " ($methodName · $ref) on {$invBefore['invoiceNumber']} — Awaiting Admin Confirmation",
            'target' => $invBefore['invoiceNumber'],
            'entityType' => 'Payment',
            'entityId' => $payId,
            'amountPkr' => $amount,
            'beforeState' => ['confirmedPaidPkr' => $beforePaid, 'confirmedPct' => $beforePct],
            'afterState' => ['confirmationStatus' => $directConfirm ? 'CONFIRMED' : 'PENDING', 'confirmedPaidPkr' => $afterPaid, 'confirmedPct' => $afterPct, 'unlockedJobs' => $unlocked],
            'severity' => $directConfirm ? 'success' : 'info',
        ]);

        json_response(['payment' => ['id' => $payId, 'amount' => $amount], 'unlockedJobs' => $unlocked], 201);
    }

    if ($method === 'POST' && preg_match('#^/api/payments/([^/]+)/confirm$#', $path, $m)) {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN']);
        $payId = $m[1];
        $stmt = $pdo->prepare("SELECT * FROM payments WHERE id = ?");
        $stmt->execute([$payId]);
        $existingPay = $stmt->fetch();
        if (!$existingPay) json_response(['error' => 'Payment not found'], 404);

        $invBefore = fetch_invoice_full($pdo, $existingPay['invoice_id']);
        $beforePct = compute_confirmed_pct($invBefore);
        $beforePaid = compute_confirmed_paid($invBefore);

        $pdo->prepare("UPDATE payments SET confirmation_status = 'CONFIRMED', confirmed_by = ?, confirmed_at = ? WHERE id = ?")
            ->execute([$user['fullName'], now_stamp(), $payId]);

        $unlocked = evaluate_cypcut_gate($pdo, $existingPay['invoice_id'], $user);
        $invAfter = fetch_invoice_full($pdo, $existingPay['invoice_id']);
        $afterPct = compute_confirmed_pct($invAfter);
        $afterPaid = compute_confirmed_paid($invAfter);

        record_audit($pdo, [
            'category' => 'FINANCE',
            'eventCode' => 'PAYMENT_CONFIRMED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "Admin confirmed bill payment PKR " . number_format((float)$existingPay['amount']) . " ({$existingPay['method']} · {$existingPay['reference']}) on {$invBefore['invoiceNumber']} — {$beforePct}% → {$afterPct}%",
            'target' => $invBefore['invoiceNumber'],
            'entityType' => 'Payment',
            'entityId' => $payId,
            'amountPkr' => (float)$existingPay['amount'],
            'beforeState' => ['confirmationStatus' => $existingPay['confirmation_status'], 'confirmedPaidPkr' => $beforePaid, 'confirmedPct' => $beforePct],
            'afterState' => ['confirmationStatus' => 'CONFIRMED', 'confirmedPaidPkr' => $afterPaid, 'confirmedPct' => $afterPct, 'unlockedJobs' => $unlocked],
            'severity' => 'success',
        ]);
        json_response(['payment' => ['id' => $payId], 'unlockedJobs' => $unlocked]);
    }

    if ($method === 'POST' && preg_match('#^/api/payments/([^/]+)/reverse$#', $path, $m)) {
        $user = require_auth();
        require_role($user, ['SUPER_ADMIN', 'ADMIN']);
        $payId = $m[1];
        $stmt = $pdo->prepare("SELECT * FROM payments WHERE id = ?");
        $stmt->execute([$payId]);
        $existingPay = $stmt->fetch();
        if (!$existingPay) json_response(['error' => 'Payment not found'], 404);

        $invBefore = fetch_invoice_full($pdo, $existingPay['invoice_id']);
        $beforePct = compute_confirmed_pct($invBefore);
        $beforePaid = compute_confirmed_paid($invBefore);

        $pdo->prepare("UPDATE payments SET confirmation_status = 'REVERSED' WHERE id = ?")->execute([$payId]);
        $affected = evaluate_cypcut_gate($pdo, $existingPay['invoice_id'], $user);
        $invAfter = fetch_invoice_full($pdo, $existingPay['invoice_id']);
        $afterPct = compute_confirmed_pct($invAfter);
        $afterPaid = compute_confirmed_paid($invAfter);

        record_audit($pdo, [
            'category' => 'FINANCE',
            'eventCode' => 'PAYMENT_REVERSED',
            'actor' => $user['fullName'],
            'actorId' => $user['id'],
            'actorEmail' => $user['email'],
            'role' => $user['role'],
            'action' => "Reversed bill payment PKR " . number_format((float)$existingPay['amount']) . " ({$existingPay['method']} · {$existingPay['reference']}) on {$invBefore['invoiceNumber']} — {$beforePct}% → {$afterPct}%",
            'target' => $invBefore['invoiceNumber'],
            'entityType' => 'Payment',
            'entityId' => $payId,
            'amountPkr' => (float)$existingPay['amount'],
            'beforeState' => ['confirmationStatus' => $existingPay['confirmation_status'], 'confirmedPaidPkr' => $beforePaid, 'confirmedPct' => $beforePct],
            'afterState' => ['confirmationStatus' => 'REVERSED', 'confirmedPaidPkr' => $afterPaid, 'confirmedPct' => $afterPct, 'affectedJobs' => $affected],
            'severity' => 'critical',
        ]);
        json_response(['payment' => ['id' => $payId], 'affectedJobs' => $affected]);
    }

    return false;
}
