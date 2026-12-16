<?php
/**
 * Invoice Model (Monthly Uninvoiced Billing & Invoice Ledger)
 */

namespace App\Models;

use App\Config\Database;

class Invoice {
    public static function all(?string $statusFilter = null): array {
        $store = Database::getStore();
        $invoices = $store['invoices'] ?? [];

        $result = [];
        foreach ($invoices as $inv) {
            if ($statusFilter && strtolower((string)($inv['status'] ?? '')) !== strtolower($statusFilter)) {
                continue;
            }
            $inv['id'] = (int)($inv['id'] ?? 0);
            $inv['total_amount_bhd'] = (float)($inv['total_amount_bhd'] ?? 0);
            $inv['generation_count'] = max(1, (int)($inv['generation_count'] ?? 1));
            if (is_string($inv['items'] ?? null)) {
                $decoded = json_decode($inv['items'], true);
                $inv['items'] = is_array($decoded) ? $decoded : [];
            } elseif (!is_array($inv['items'] ?? null)) {
                $inv['items'] = [];
            }
            if (is_string($inv['claim_ids'] ?? null)) {
                $decodedIds = json_decode($inv['claim_ids'], true);
                $inv['claim_ids'] = is_array($decodedIds) ? $decodedIds : [];
            } elseif (!is_array($inv['claim_ids'] ?? null)) {
                $inv['claim_ids'] = [];
            }
            $result[] = $inv;
        }

        usort($result, fn($a, $b) => $b['id'] <=> $a['id']);
        return $result;
    }

    public static function find(int $id): ?array {
        foreach (self::all() as $inv) {
            if ((int)$inv['id'] === $id) return $inv;
        }
        return null;
    }

    public static function generateNextCode(): string {
        $store = Database::getStore();
        $invoices = $store['invoices'] ?? [];
        $year = date('Y');
        $prefix = "INV-{$year}-";
        $maxSeq = 0;
        foreach ($invoices as $inv) {
            $code = (string)($inv['invoice_no'] ?? '');
            if (strpos($code, $prefix) === 0) {
                $num = (int)substr($code, strlen($prefix));
                if ($num > $maxSeq) $maxSeq = $num;
            }
        }
        return $prefix . sprintf('%03d', $maxSeq + 1);
    }

    public static function create(array $data, ?string $actorName = null): array {
        $store = Database::getStore();
        if (!isset($store['invoices'])) {
            $store['invoices'] = [];
        }

        $id = count($store['invoices']) > 0 ? max(array_column($store['invoices'], 'id')) + 1 : 1;
        $invoiceNo = !empty($data['invoice_no']) ? trim((string)$data['invoice_no']) : self::generateNextCode();
        $invoiceDate = !empty($data['invoice_date']) ? trim((string)$data['invoice_date']) : date('Y-m-d');
        $dueDate = !empty($data['due_date']) ? trim((string)$data['due_date']) : $invoiceDate;

        $items = is_array($data['items'] ?? null) ? $data['items'] : [];
        $claimIds = [];
        $totalAmount = 0.0;
        $employers = [];

        foreach ($items as &$it) {
            $amt = (float)($it['amount_bhd'] ?? $it['claim_amount_bhd'] ?? 0);
            $it['amount_bhd'] = round($amt, 3);
            $totalAmount += $amt;
            if (!empty($it['claim_id'])) {
                $claimIds[] = (int)$it['claim_id'];
            }
            if (!empty($it['company_name'])) {
                $employers[] = trim((string)$it['company_name']);
            }
        }
        unset($it);

        if (isset($data['claim_ids']) && is_array($data['claim_ids'])) {
            $claimIds = array_values(array_unique(array_merge($claimIds, array_map('intval', $data['claim_ids']))));
        }

        $uniqueEmployers = array_values(array_unique(array_filter($employers)));
        $companyName = !empty($data['company_name'])
            ? trim((string)$data['company_name'])
            : (count($uniqueEmployers) === 1 ? $uniqueEmployers[0] : (count($uniqueEmployers) > 1 ? 'Multiple Employers (' . count($uniqueEmployers) . ')' : 'Employer'));

        $now = date('Y-m-d H:i:s');
        $newInvoice = [
            'id'               => $id,
            'invoice_no'       => $invoiceNo,
            'invoice_date'     => $invoiceDate,
            'due_date'         => $dueDate,
            'company_name'     => $companyName,
            'total_amount_bhd' => round($totalAmount > 0 ? $totalAmount : (float)($data['total_amount_bhd'] ?? 0), 3),
            'status'           => !empty($data['status']) ? strtolower(trim((string)$data['status'])) : 'issued',
            'generation_count' => max(1, (int)($data['generation_count'] ?? 1)),
            'notes'            => trim((string)($data['notes'] ?? '')),
            'items'            => $items,
            'claim_ids'        => $claimIds,
            'created_by'       => $actorName ?: 'System',
            'created_at'       => $now,
            'updated_at'       => $now
        ];

        $store['invoices'][] = $newInvoice;
        Database::saveStore($store);
        return $newInvoice;
    }

    public static function update(int $id, array $data): ?array {
        $store = Database::getStore();
        if (empty($store['invoices'])) return null;

        foreach ($store['invoices'] as &$inv) {
            if ((int)$inv['id'] === $id) {
                if (isset($data['status'])) $inv['status'] = strtolower(trim((string)$data['status']));
                if (isset($data['invoice_date'])) $inv['invoice_date'] = trim((string)$data['invoice_date']);
                if (isset($data['due_date'])) $inv['due_date'] = trim((string)$data['due_date']);
                if (isset($data['notes'])) $inv['notes'] = trim((string)$data['notes']);
                if (!empty($data['increment_count'])) {
                    $inv['generation_count'] = max(1, (int)($inv['generation_count'] ?? 1)) + 1;
                } elseif (isset($data['generation_count'])) {
                    $inv['generation_count'] = max(1, (int)$data['generation_count']);
                }
                $inv['updated_at'] = date('Y-m-d H:i:s');
                Database::saveStore($store);
                return self::find($id);
            }
        }
        return null;
    }

    public static function delete(int $id): bool {
        $store = Database::getStore();
        if (empty($store['invoices'])) return false;
        $before = count($store['invoices']);
        $store['invoices'] = array_values(array_filter($store['invoices'], fn($inv) => (int)$inv['id'] !== $id));
        if (count($store['invoices']) < $before) {
            Database::saveStore($store);
            return true;
        }
        return false;
    }
}
