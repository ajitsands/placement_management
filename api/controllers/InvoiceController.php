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

    public function create(array $data): void {
        $items = $data['items'] ?? [];
        if (!is_array($items) || empty($items)) {
            Response::error('Please select at least one uninvoiced item to generate an invoice', 400);
        }

        $user = Auth::getCurrentUser();
        $actorName = $user['full_name'] ?? ($user['username'] ?? 'System');
        $invoice = Invoice::create($data, $actorName);

        AuditLog::log(
            'INVOICE_GENERATED',
            'invoice',
            (int)$invoice['id'],
            $invoice['invoice_no'],
            "Generated Invoice {$invoice['invoice_no']} for {$invoice['company_name']} (" . count($invoice['items']) . " item(s), BHD " . number_format($invoice['total_amount_bhd'], 3) . ").",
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

        Response::json($updated, 200, 'Invoice updated successfully');
    }

    public function delete(array $data, array $params): void {
        $id = (int)($params['id'] ?? 0);
        if ($id <= 0) {
            Response::error('Invalid Invoice ID', 400);
        }

        if (!Invoice::delete($id)) {
            Response::notFound('Invoice not found');
        }

        Response::json(['id' => $id], 200, 'Invoice deleted successfully');
    }
}
