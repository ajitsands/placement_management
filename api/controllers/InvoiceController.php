<?php
/**
 * Invoice Controller - Monthly Uninvoiced Billing & Invoice Ledger
 */

namespace App\Controllers;

use App\Core\Auth;
use App\Core\Response;
use App\Models\Invoice;
use App\Models\AuditLog;

class InvoiceController {
    public function index(array $data): void {
        $status = $data['status'] ?? null;
        $invoices = Invoice::all($status);
        Response::json([
            'count'    => count($invoices),
            'invoices' => $invoices
        ]);
    }

    public function nextCode(): void {
        Response::json(['next_code' => Invoice::generateNextCode()]);
    }

    public function logs(array $data): void {
        $allLogs = AuditLog::all(null, null, 1000);
        $invoiceLogs = array_values(array_filter($allLogs, function ($l) {
            $type = strtolower((string)($l['entity_type'] ?? ''));
            $action = strtoupper((string)($l['action'] ?? ''));
            return $type === 'invoice' || strpos($action, 'INVOICE_') === 0;
        }));
        Response::json([
            'count' => count($invoiceLogs),
            'logs'  => $invoiceLogs
        ]);
    }

    public function create(array $data): void {
        $items = $data['items'] ?? [];
        if (!is_array($items) || empty($items)) {
            Response::error('Please select at least one uninvoiced item to generate an invoice', 400);
        }

        $user = Auth::getCurrentUser();
        $actorName = $user['full_name'] ?? ($user['username'] ?? 'System');
        $invoice = Invoice::create($data, $actorName);

        $itemSummaries = [];
        foreach ($invoice['items'] ?? [] as $it) {
            $cName = $it['candidate_name'] ?? 'Candidate';
            $cRef = $it['candidate_ref'] ?? '';
            $clRef = $it['claim_ref'] ?? (!empty($it['claim_id']) ? 'CLM-' . $it['claim_id'] : '');
            $amt = number_format((float)($it['amount_bhd'] ?? 0), 3);
            $itemSummaries[] = trim("{$cName}" . ($cRef ? " ({$cRef})" : '') . ($clRef ? " [{$clRef}]" : '') . " BHD {$amt}");
        }
        $itemsText = !empty($itemSummaries) ? ' | Items: ' . implode('; ', $itemSummaries) : '';

        AuditLog::log(
            'INVOICE_GENERATED',
            'invoice',
            (int)$invoice['id'],
            $invoice['invoice_no'],
            "Generated Invoice {$invoice['invoice_no']} for {$invoice['company_name']} (" . count($invoice['items']) . " item(s), BHD " . number_format($invoice['total_amount_bhd'], 3) . ").{$itemsText}",
            $user
        );

        Response::json($invoice, 201, "Invoice {$invoice['invoice_no']} generated successfully");
    }

    public function update(array $data, array $params): void {
        $id = (int)($params['id'] ?? 0);
        if ($id <= 0) {
            Response::error('Invalid Invoice ID', 400);
        }

        $updated = Invoice::update($id, $data);
        if (!$updated) {
            Response::notFound('Invoice not found');
        }

        $user = Auth::getCurrentUser();
        if (!empty($data['increment_count'])) {
            AuditLog::log(
                'INVOICE_PRINTED',
                'invoice',
                (int)$updated['id'],
                $updated['invoice_no'],
                "Printed / Re-generated Invoice {$updated['invoice_no']} for {$updated['company_name']} (Total Generations: {$updated['generation_count']}x, BHD " . number_format($updated['total_amount_bhd'], 3) . ").",
                $user
            );
        } elseif (isset($data['status']) && strtolower((string)$data['status']) === 'paid') {
            AuditLog::log(
                'INVOICE_PAID',
                'invoice',
                (int)$updated['id'],
                $updated['invoice_no'],
                "Marked Invoice {$updated['invoice_no']} as PAID for {$updated['company_name']} (BHD " . number_format($updated['total_amount_bhd'], 3) . ").",
                $user
            );
        } else {
            AuditLog::log(
                'INVOICE_UPDATED',
                'invoice',
                (int)$updated['id'],
                $updated['invoice_no'],
                "Updated Invoice {$updated['invoice_no']} for {$updated['company_name']} (Status: {$updated['status']}).",
                $user
            );
        }

        Response::json($updated, 200, 'Invoice updated successfully');
    }

    public function delete(array $data, array $params): void {
        $id = (int)($params['id'] ?? 0);
        if ($id <= 0) {
            Response::error('Invalid Invoice ID', 400);
        }

        $existing = Invoice::find($id);
        if (!Invoice::delete($id)) {
            Response::notFound('Invoice not found');
        }

        if ($existing) {
            $user = Auth::getCurrentUser();
            AuditLog::log(
                'INVOICE_DELETED',
                'invoice',
                $id,
                $existing['invoice_no'] ?? "INV-{$id}",
                "Deleted Invoice " . ($existing['invoice_no'] ?? "#{$id}") . " for " . ($existing['company_name'] ?? 'Employer') . " (BHD " . number_format((float)($existing['total_amount_bhd'] ?? 0), 3) . ").",
                $user
            );
        }

        Response::json(['id' => $id], 200, 'Invoice deleted successfully');
    }
}
