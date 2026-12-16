<?php
/**
 * Database Connection & Data Access Layer
 * Candidate Placement & Claims Management System
 */

namespace App\Config;

use PDO;
use Exception;

class Database {
    private static ?PDO $pdo = null;
    private static bool $useMySQL = false;
    private static string $storeFile = __DIR__ . '/../data/store.json';
    private static ?array $storeCache = null;

    public static function getConnection(): ?PDO {
        if (self::$pdo === null) {
            $hosts = [Config::getDbHost()];
            if (Config::getDbHost() === '127.0.0.1') $hosts[] = 'localhost';
            if (Config::getDbHost() === 'localhost') $hosts[] = '127.0.0.1';

            foreach ($hosts as $host) {
                try {
                    $dsn = sprintf(
                        'mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',
                        $host,
                        Config::getDbPort(),
                        Config::getDbName()
                    );
                    self::$pdo = new PDO($dsn, Config::getDbUser(), Config::getDbPass(), [
                        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                        PDO::ATTR_TIMEOUT            => 2
                    ]);
                    self::$useMySQL = true;
                    try {
                        self::ensureDisputeColumns(self::$pdo);
                        self::ensureClaimColumns(self::$pdo);
                        self::ensurePaymentColumns(self::$pdo);
                        self::ensureJobsTable(self::$pdo);
                        self::ensureCandidateJobColumn(self::$pdo);
                        self::ensureCandidateCenterColumn(self::$pdo);
                        self::ensureChecklistTables(self::$pdo);
                        self::ensureCandidateChecklistColumns(self::$pdo);
                        self::ensureDocumentCategoriesTable(self::$pdo);
                        self::ensureAuditLogsTable(self::$pdo);
                        self::ensureEventsTables(self::$pdo);
                        self::ensureCandidateApprovalColumns(self::$pdo);
                        self::ensureCandidateExtraColumns(self::$pdo);
                        self::ensureInterviewTables(self::$pdo);
                        self::ensureInvoicesTable(self::$pdo);
                        self::ensureClaimColumns(self::$pdo);
                    } catch (Exception $migrationError) {
                        // Non-fatal: continue with existing schema
                    }
                    break;
                } catch (Exception $e) {
                    self::$useMySQL = false;
                    self::$pdo = null;
                }
            }
        }
        return self::$pdo;
    }

    /**
     * Ensure the disputes table has the columns needed for edited details and attachments.
     */
    private static function ensureDisputeColumns(PDO $pdo): void {
        $wanted = [
            'attachments'            => 'LONGTEXT NULL',
            'assigned_case_managers' => 'LONGTEXT NULL',
            'follow_ups'             => 'LONGTEXT NULL',
            'remarks'                => 'TEXT NULL',
            'milestone_id'           => 'INT NULL',
            'candidate_id'           => 'INT NULL',
            'updated_at'             => 'DATETIME NULL',
            'reinstated_date'        => 'DATE NULL',
            'terminated_date'        => 'DATE NULL'
        ];
        $stmt = $pdo->query(
            "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'disputes'"
        );
        $existing = array_map('strtolower', array_column($stmt->fetchAll(), 'COLUMN_NAME'));
        if (empty($existing)) {
            return; // table not present yet
        }
        foreach ($wanted as $col => $def) {
            if (!in_array($col, $existing, true)) {
                $pdo->exec("ALTER TABLE disputes ADD COLUMN {$col} {$def}");
            }
        }
    }

    /**
     * Ensure the claims table has the columns needed for tracking company claim amount vs Tamkeen portal approved amount and variance.
     */
    private static function ensureClaimColumns(PDO $pdo): void {
        $wanted = [
            'company_claim_amount_bhd' => 'DECIMAL(10, 3) NULL DEFAULT NULL',
            'difference_amount_bhd'    => 'DECIMAL(10, 3) NULL DEFAULT 0.000',
        ];
        $stmt = $pdo->query(
            "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'claims'"
        );
        $existing = array_map('strtolower', array_column($stmt->fetchAll(), 'COLUMN_NAME'));
        if (empty($existing)) {
            return;
        }
        foreach ($wanted as $col => $def) {
            if (!in_array($col, $existing, true)) {
                $pdo->exec("ALTER TABLE claims ADD COLUMN {$col} {$def}");
            }
        }

        // Ensure claim_type supports 'additional' (Additional Gate)
        $colStmt = $pdo->query(
            "SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'claims' AND COLUMN_NAME = 'claim_type'"
        );
        $colInfo = $colStmt ? $colStmt->fetch() : null;
        if ($colInfo && isset($colInfo['COLUMN_TYPE']) && stripos($colInfo['COLUMN_TYPE'], 'enum(') !== false && stripos($colInfo['COLUMN_TYPE'], 'additional') === false) {
            $pdo->exec("ALTER TABLE claims MODIFY COLUMN claim_type VARCHAR(50) NOT NULL DEFAULT 'placement'");
        }
    }

    /**
     * Ensure payments table supports candidate-direct Tamkeen receipts (candidate_id column & nullable claim_id).
     */
    private static function ensurePaymentColumns(PDO $pdo): void {
        $stmt = $pdo->query(
            "SELECT COLUMN_NAME, IS_NULLABLE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payments'"
        );
        $cols = $stmt ? $stmt->fetchAll() : [];
        if (empty($cols)) {
            return;
        }
        $existing = [];
        foreach ($cols as $col) {
            $existing[strtolower($col['COLUMN_NAME'])] = strtoupper((string)$col['IS_NULLABLE']);
        }
        if (!isset($existing['candidate_id'])) {
            $pdo->exec("ALTER TABLE payments ADD COLUMN candidate_id INT NULL AFTER claim_id");
        }
        if (isset($existing['claim_id']) && $existing['claim_id'] === 'NO') {
            $pdo->exec("ALTER TABLE payments MODIFY COLUMN claim_id INT NULL");
        }
    }

    private static function ensureJobsTable(PDO $pdo): void {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS `jobs` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `job_code` VARCHAR(64) NOT NULL UNIQUE,
                `job_title` VARCHAR(191) NOT NULL,
                `company_name` VARCHAR(191) NOT NULL,
                `employer_cr` VARCHAR(64) NULL,
                `department` VARCHAR(128) NULL,
                `salary_offered_bhd` DECIMAL(10, 3) NOT NULL DEFAULT 500.000,
                `vacancies_count` INT NOT NULL DEFAULT 1,
                `status` ENUM('active', 'filled', 'closed') NOT NULL DEFAULT 'active',
                `requirements` TEXT NULL,
                `description` TEXT NULL,
                `assigned_case_managers` TEXT NULL,
                `created_by` INT NULL,
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX `idx_jobs_company` (`company_name`),
                INDEX `idx_jobs_status` (`status`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        ");

        try {
            $colCheck = $pdo->query("SHOW COLUMNS FROM `jobs` LIKE 'assigned_case_managers'")->fetch();
            if (!$colCheck) {
                $pdo->exec("ALTER TABLE `jobs` ADD COLUMN `assigned_case_managers` TEXT NULL");
            }
            $colCheck2 = $pdo->query("SHOW COLUMNS FROM `jobs` LIKE 'assigned_candidates'")->fetch();
            if (!$colCheck2) {
                $pdo->exec("ALTER TABLE `jobs` ADD COLUMN `assigned_candidates` LONGTEXT NULL");
            }
        } catch (\Exception $e) {
            try {
                $stmt = $pdo->query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jobs'");
                $existing = array_map('strtolower', array_column($stmt->fetchAll(), 'COLUMN_NAME'));
                if (!in_array('assigned_case_managers', $existing, true)) {
                    $pdo->exec("ALTER TABLE `jobs` ADD COLUMN `assigned_case_managers` TEXT NULL");
                }
            } catch (\Exception $e2) {
                // Column check fallback
            }
        }
    }

    private static function ensureCandidateJobColumn(PDO $pdo): void {
        $stmt = $pdo->query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'candidates'");
        $existing = array_map('strtolower', array_column($stmt->fetchAll(), 'COLUMN_NAME'));
        if (!in_array('job_id', $existing, true)) {
            $pdo->exec("ALTER TABLE candidates ADD COLUMN job_id INT NULL");
        }
        if (!in_array('job_code', $existing, true)) {
            $pdo->exec("ALTER TABLE candidates ADD COLUMN job_code VARCHAR(64) NULL");
        }
    }

    private static function ensureChecklistTables(PDO $pdo): void {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS `checklist_masters` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `code` VARCHAR(64) NOT NULL UNIQUE,
                `title` VARCHAR(191) NOT NULL,
                `description` TEXT NULL,
                `category` VARCHAR(64) NOT NULL DEFAULT 'Identity & Legal',
                `weight` INT NOT NULL DEFAULT 15,
                `is_mandatory` TINYINT(1) NOT NULL DEFAULT 1,
                `display_order` INT NOT NULL DEFAULT 1,
                `is_active` TINYINT(1) NOT NULL DEFAULT 1,
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX `idx_checklist_code` (`code`),
                INDEX `idx_checklist_order` (`display_order`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        ");
    }

    private static function ensureDocumentCategoriesTable(PDO $pdo): void {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS `document_categories` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `code` VARCHAR(64) NOT NULL UNIQUE,
                `name` VARCHAR(191) NOT NULL,
                `icon` VARCHAR(32) NOT NULL DEFAULT '📄',
                `description` TEXT NULL,
                `is_mandatory` TINYINT(1) NOT NULL DEFAULT 0,
                `display_order` INT NOT NULL DEFAULT 1,
                `is_active` TINYINT(1) NOT NULL DEFAULT 1,
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX `idx_doc_cat_code` (`code`),
                INDEX `idx_doc_cat_order` (`display_order`),
                INDEX `idx_doc_cat_active` (`is_active`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        ");
    }

    private static function ensureCandidateChecklistColumns(PDO $pdo): void {
        $stmt = $pdo->query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'candidates'");
        $existing = array_map('strtolower', array_column($stmt->fetchAll(), 'COLUMN_NAME'));
        if (!in_array('checklist_completion_pct', $existing, true)) {
            $pdo->exec("ALTER TABLE candidates ADD COLUMN checklist_completion_pct INT NOT NULL DEFAULT 0");
        }
        if (!in_array('checklist_items', $existing, true)) {
            $pdo->exec("ALTER TABLE candidates ADD COLUMN checklist_items LONGTEXT NULL");
        }
        if (!in_array('date_of_birth', $existing, true)) {
            $pdo->exec("ALTER TABLE candidates ADD COLUMN date_of_birth DATE NULL AFTER education");
        }
        if (!in_array('phone', $existing, true)) {
            $pdo->exec("ALTER TABLE candidates ADD COLUMN phone VARCHAR(64) NULL AFTER cpr_no");
        }
        if (!in_array('email', $existing, true)) {
            $pdo->exec("ALTER TABLE candidates ADD COLUMN email VARCHAR(191) NULL AFTER phone");
        }
        if (!in_array('last_renewal_date', $existing, true)) {
            $pdo->exec("ALTER TABLE candidates ADD COLUMN last_renewal_date DATE NULL AFTER registration_date");
        }
        if (!in_array('renewals_count', $existing, true)) {
            $pdo->exec("ALTER TABLE candidates ADD COLUMN renewals_count INT NOT NULL DEFAULT 0 AFTER last_renewal_date");
        }
        if (!in_array('renewal_history', $existing, true)) {
            $pdo->exec("ALTER TABLE candidates ADD COLUMN renewal_history LONGTEXT NULL AFTER renewals_count");
        }

        try {
            $pdo->exec("ALTER TABLE `candidates` MODIFY COLUMN `status` VARCHAR(32) NOT NULL DEFAULT 'registered'");
        } catch (\PDOException $e) {
            // Ignore if already modified
        }
    }

    private static function ensureCandidateCenterColumn(PDO $pdo): void {
        $stmt = $pdo->query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'candidates'");
        $existing = array_map('strtolower', array_column($stmt->fetchAll(), 'COLUMN_NAME'));
        if (!in_array('center', $existing, true)) {
            $pdo->exec("ALTER TABLE candidates ADD COLUMN center VARCHAR(100) NOT NULL DEFAULT 'Enma Mall' AFTER case_manager_name");
        }
    }

    private static function ensureCandidateApprovalColumns(PDO $pdo): void {
        $stmt = $pdo->query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'candidates'");
        $existing = array_map('strtolower', array_column($stmt->fetchAll(), 'COLUMN_NAME'));
        if (!in_array('approved_by_job_center', $existing, true)) {
            $pdo->exec("ALTER TABLE candidates ADD COLUMN approved_by_job_center VARCHAR(16) NOT NULL DEFAULT 'Yes'");
        }
        if (!in_array('job_center_approved_at', $existing, true)) {
            $pdo->exec("ALTER TABLE candidates ADD COLUMN job_center_approved_at DATETIME NULL");
        }
        if (!in_array('job_center_approved_by', $existing, true)) {
            $pdo->exec("ALTER TABLE candidates ADD COLUMN job_center_approved_by VARCHAR(191) NULL");
        }
        if (!in_array('approved_by_tamkeen', $existing, true)) {
            $pdo->exec("ALTER TABLE candidates ADD COLUMN approved_by_tamkeen VARCHAR(16) NOT NULL DEFAULT 'No'");
        }
        if (!in_array('tamkeen_approval_date', $existing, true)) {
            $pdo->exec("ALTER TABLE candidates ADD COLUMN tamkeen_approval_date DATE NULL");
        }
        if (!in_array('tamkeen_approval_notes', $existing, true)) {
            $pdo->exec("ALTER TABLE candidates ADD COLUMN tamkeen_approval_notes TEXT NULL");
        }
        if (!in_array('tamkeen_approved_by', $existing, true)) {
            $pdo->exec("ALTER TABLE candidates ADD COLUMN tamkeen_approved_by VARCHAR(191) NULL");
        }
        if (!in_array('tamkeen_approved_at', $existing, true)) {
            $pdo->exec("ALTER TABLE candidates ADD COLUMN tamkeen_approved_at DATETIME NULL");
        }
    }

    /**
     * Ensure candidates table has hot_lists and assigned_case_managers columns.
     */
    private static function ensureCandidateExtraColumns(PDO $pdo): void {
        try {
            $stmt = $pdo->query("SHOW COLUMNS FROM candidates");
            $existing = array_map('strtolower', array_column($stmt->fetchAll(), 'Field'));
            if (empty($existing)) return;
            if (!in_array('hot_lists', $existing, true)) {
                $pdo->exec("ALTER TABLE candidates ADD COLUMN hot_lists LONGTEXT NULL");
            }
            if (!in_array('assigned_case_managers', $existing, true)) {
                $pdo->exec("ALTER TABLE candidates ADD COLUMN assigned_case_managers LONGTEXT NULL");
            }
        } catch (Exception $e) {
        }
    }

    private static function ensureEventsTables(PDO $pdo): void {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS `events` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `event_code` VARCHAR(64) NOT NULL UNIQUE,
                `module_type` ENUM('training', 'career_fair') NOT NULL DEFAULT 'training',
                `title` VARCHAR(255) NOT NULL,
                `event_date` DATE NOT NULL,
                `event_time` VARCHAR(64) NULL,
                `location` VARCHAR(255) NOT NULL,
                `remarks` TEXT NULL,
                `status` ENUM('upcoming', 'active', 'completed', 'cancelled') NOT NULL DEFAULT 'upcoming',
                `created_by` INT NULL,
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX `idx_events_module` (`module_type`),
                INDEX `idx_events_date` (`event_date`),
                INDEX `idx_events_status` (`status`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        ");

        $pdo->exec("
            CREATE TABLE IF NOT EXISTS `event_attendees` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `event_id` INT NOT NULL,
                `candidate_id` INT NOT NULL,
                `status` ENUM('invited', 'registered', 'attended', 'absent', 'cancelled') NOT NULL DEFAULT 'attended',
                `attended_at` DATETIME NULL,
                `notes` TEXT NULL,
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY `uk_event_candidate` (`event_id`, `candidate_id`),
                INDEX `idx_ea_event` (`event_id`),
                INDEX `idx_ea_candidate` (`candidate_id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        ");

        // Ensure existing event_attendees.status ENUM includes 'invited'
        try {
            $col = $pdo->query("SHOW COLUMNS FROM `event_attendees` LIKE 'status'")->fetch();
            if ($col && isset($col['Type']) && stripos($col['Type'], "'invited'") === false) {
                $pdo->exec("ALTER TABLE `event_attendees` MODIFY COLUMN `status` ENUM('invited', 'registered', 'attended', 'absent', 'cancelled') NOT NULL DEFAULT 'attended'");
            }
        } catch (\Throwable $e) {
            // Non-fatal if column already updated
        }
    }

    private static function ensureInterviewTables(PDO $pdo): void {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS `job_interviews` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `interview_code` VARCHAR(64) NOT NULL UNIQUE,
                `job_id` INT NOT NULL,
                `interview_date` DATE NOT NULL,
                `interview_time` VARCHAR(64) NULL,
                `location` VARCHAR(255) NOT NULL,
                `remarks` TEXT NULL,
                `status` ENUM('scheduled', 'in_progress', 'completed', 'cancelled') NOT NULL DEFAULT 'scheduled',
                `created_by` INT NULL,
                `created_by_name` VARCHAR(150) NULL,
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX `idx_ji_job` (`job_id`),
                INDEX `idx_ji_date` (`interview_date`),
                INDEX `idx_ji_status` (`status`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        ");

        $pdo->exec("
            CREATE TABLE IF NOT EXISTS `job_interview_candidates` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `interview_id` INT NOT NULL,
                `candidate_id` INT NOT NULL,
                `status` ENUM('scheduled', 'attended', 'passed', 'rejected', 'absent', 'cancelled') NOT NULL DEFAULT 'scheduled',
                `remarks` TEXT NULL,
                `attended_at` DATETIME NULL,
                `updated_by_name` VARCHAR(150) NULL,
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY `uk_interview_candidate` (`interview_id`, `candidate_id`),
                INDEX `idx_jic_interview` (`interview_id`),
                INDEX `idx_jic_candidate` (`candidate_id`),
                INDEX `idx_jic_status` (`status`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        ");
    }

    public static function isMySQL(): bool {
        self::getConnection();
        return self::$useMySQL;
    }

    public static function getStore(): array {
        if (self::$storeCache !== null) {
            return self::$storeCache;
        }
        if (self::isMySQL()) {
            try {
                self::$storeCache = self::loadStoreFromMySQL();
                return self::$storeCache;
            } catch (Exception $e) {
                // Graceful fallback to store.json if query fails
            }
        }

        if (!file_exists(self::$storeFile)) {
            self::initStore();
        }
        $data = file_get_contents(self::$storeFile);
        $decoded = json_decode($data, true);
        if (!is_array($decoded)) {
            $decoded = [];
        }

        if (!isset($decoded['events'])) {
            $decoded['events'] = self::getDefaultEvents();
        }
        if (!isset($decoded['event_attendees'])) {
            $decoded['event_attendees'] = [];
        }
        if (!isset($decoded['job_interviews'])) {
            $decoded['job_interviews'] = self::getDefaultInterviews();
        }
        if (!isset($decoded['job_interview_candidates'])) {
            $decoded['job_interview_candidates'] = self::getDefaultInterviewCandidates();
        }
        if (!empty($decoded['candidates']) && is_array($decoded['candidates'])) {
            foreach ($decoded['candidates'] as &$c) {
                if (empty($c['center'])) {
                    $c['center'] = 'Enma Mall';
                }
            }
        }

        self::$storeCache = $decoded;
        return $decoded;
    }

    public static function saveStore(array $data): bool {
        self::$storeCache = null;
        // 1. If MySQL is connected, persist to MySQL relational tables
        if (self::isMySQL()) {
            try {
                self::saveStoreToMySQL($data);
            } catch (Exception $e) {
                // Keep local store.json synced even if MySQL throws an error
            }
        }

        // 2. Persist to local JSON store as atomic fallback cache
        $dir = dirname(self::$storeFile);
        if (!is_dir($dir)) {
            mkdir($dir, 0777, true);
        }
        return (bool) file_put_contents(self::$storeFile, json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
    }

    /**
     * Fetch store directly from live MySQL tables
     */
    private static function loadStoreFromMySQL(): array {
        $pdo = self::getConnection();
        if (!$pdo) {
            throw new Exception("MySQL connection unavailable");
        }

        // Settings
        $settings = [];
        $settingsRows = $pdo->query("SELECT setting_key, setting_value FROM settings")->fetchAll();
        foreach ($settingsRows as $r) {
            $v = $r['setting_value'];
            if (is_numeric($v) && strpos($v, '.') === false) $v = (int)$v;
            $settings[$r['setting_key']] = $v;
        }

        // Users
        $users = array_map(function($u) {
            $u['id'] = (int)$u['id'];
            $u['is_active'] = (int)$u['is_active'];
            return $u;
        }, $pdo->query("SELECT * FROM users ORDER BY id ASC")->fetchAll());

        // Candidates
        $candidates = array_map(function($c) {
            $c['id'] = (int)$c['id'];
            $c['salary_bhd'] = (float)$c['salary_bhd'];
            $c['case_manager_id'] = $c['case_manager_id'] !== null ? (int)$c['case_manager_id'] : null;
            $c['status'] = $c['status'] ?? 'placed';
            $c['registration_date'] = $c['registration_date'] ?? $c['joining_date'] ?? date('Y-m-d');
            $c['last_renewal_date'] = $c['last_renewal_date'] ?? null;
            $c['renewals_count'] = isset($c['renewals_count']) ? (int)$c['renewals_count'] : 0;
            if (isset($c['renewal_history']) && is_string($c['renewal_history'])) {
                $decodedRenewals = json_decode($c['renewal_history'], true);
                $c['renewal_history'] = is_array($decodedRenewals) ? $decodedRenewals : [];
            } else {
                $c['renewal_history'] = is_array($c['renewal_history'] ?? null) ? $c['renewal_history'] : [];
            }
            $c['date_of_birth'] = $c['date_of_birth'] ?? null;
            $c['phone'] = $c['phone'] ?? null;
            $c['email'] = $c['email'] ?? null;
            $c['center'] = !empty($c['center']) ? $c['center'] : 'Enma Mall';
            $c['remarks'] = $c['remarks'] ?? $c['notes'] ?? '';
            $c['checklist_completion_pct'] = isset($c['checklist_completion_pct']) ? (int)$c['checklist_completion_pct'] : 0;
            if (isset($c['checklist_items']) && is_string($c['checklist_items'])) {
                $decodedItems = json_decode($c['checklist_items'], true);
                $c['checklist_items'] = is_array($decodedItems) ? $decodedItems : [];
            } else {
                $c['checklist_items'] = is_array($c['checklist_items'] ?? null) ? $c['checklist_items'] : [];
            }
            if (isset($c['documents']) && is_string($c['documents'])) {
                $decodedDocs = json_decode($c['documents'], true);
                $c['documents'] = is_array($decodedDocs) ? $decodedDocs : [];
            } else {
                $c['documents'] = is_array($c['documents'] ?? null) ? $c['documents'] : [];
            }
            $c['approved_by_job_center'] = !empty($c['approved_by_job_center']) ? $c['approved_by_job_center'] : 'Yes';
            $c['job_center_approved_at'] = $c['job_center_approved_at'] ?? $c['registration_date'] ?? date('Y-m-d H:i:s');
            $c['job_center_approved_by'] = $c['job_center_approved_by'] ?? $c['case_manager_name'] ?? 'Job Center';
            $c['approved_by_tamkeen'] = !empty($c['approved_by_tamkeen']) ? $c['approved_by_tamkeen'] : 'No';
            $c['tamkeen_approval_date'] = $c['tamkeen_approval_date'] ?? null;
            $c['tamkeen_approval_notes'] = $c['tamkeen_approval_notes'] ?? null;
            $c['tamkeen_approved_by'] = $c['tamkeen_approved_by'] ?? null;
            $c['tamkeen_approved_at'] = $c['tamkeen_approved_at'] ?? null;
            if (isset($c['hot_lists']) && is_string($c['hot_lists'])) {
                $decodedHot = json_decode($c['hot_lists'], true);
                $c['hot_lists'] = is_array($decodedHot) ? $decodedHot : [];
            } else {
                $c['hot_lists'] = is_array($c['hot_lists'] ?? null) ? $c['hot_lists'] : [];
            }
            if (isset($c['assigned_case_managers']) && is_string($c['assigned_case_managers'])) {
                $decodedCms = json_decode($c['assigned_case_managers'], true);
                $c['assigned_case_managers'] = is_array($decodedCms) ? $decodedCms : [];
            } else {
                $c['assigned_case_managers'] = is_array($c['assigned_case_managers'] ?? null) ? $c['assigned_case_managers'] : [];
            }
            return $c;
        }, $pdo->query("SELECT * FROM candidates ORDER BY id ASC")->fetchAll());

        // Milestones
        $milestones = array_map(function($m) {
            $m['id'] = (int)$m['id'];
            $m['candidate_id'] = (int)$m['candidate_id'];
            $m['alert_dispatched'] = (int)$m['alert_dispatched'];
            return $m;
        }, $pdo->query("SELECT * FROM milestones ORDER BY id ASC")->fetchAll());

        // Claims
        $claims = array_map(function($cl) {
            $cl['id'] = (int)$cl['id'];
            $cl['candidate_id'] = (int)$cl['candidate_id'];
            $cl['milestone_id'] = $cl['milestone_id'] !== null ? (int)$cl['milestone_id'] : null;
            $cl['claim_amount_bhd'] = (float)$cl['claim_amount_bhd'];
            $cl['company_claim_amount_bhd'] = isset($cl['company_claim_amount_bhd']) && $cl['company_claim_amount_bhd'] !== null
                ? (float)$cl['company_claim_amount_bhd']
                : (float)$cl['claim_amount_bhd'];
            $cl['difference_amount_bhd'] = isset($cl['difference_amount_bhd']) && $cl['difference_amount_bhd'] !== null
                ? (float)$cl['difference_amount_bhd']
                : round((float)$cl['company_claim_amount_bhd'] - (float)$cl['claim_amount_bhd'], 3);
            $cl['case_manager_id'] = $cl['case_manager_id'] !== null ? (int)$cl['case_manager_id'] : null;
            return $cl;
        }, $pdo->query("SELECT * FROM claims ORDER BY id ASC")->fetchAll());

        // Disputes
        $disputes = array_map(function($d) {
            $d['id'] = (int)$d['id'];
            $d['claim_id'] = (int)$d['claim_id'];
            $d['handled_by_user_id'] = $d['handled_by_user_id'] !== null ? (int)$d['handled_by_user_id'] : null;
            if (isset($d['milestone_id'])) $d['milestone_id'] = (int)$d['milestone_id'];
            if (isset($d['candidate_id'])) $d['candidate_id'] = (int)$d['candidate_id'];
            if (!empty($d['attachments']) && is_string($d['attachments'])) {
                $decodedAtt = json_decode($d['attachments'], true);
                $d['attachments'] = is_array($decodedAtt) ? $decodedAtt : [];
            } else if (empty($d['attachments']) || !is_array($d['attachments'])) {
                $d['attachments'] = [];
            }
            if (!empty($d['assigned_case_managers']) && is_string($d['assigned_case_managers'])) {
                $decodedCms = json_decode($d['assigned_case_managers'], true);
                $d['assigned_case_managers'] = is_array($decodedCms) ? $decodedCms : [];
            } else if (empty($d['assigned_case_managers']) || !is_array($d['assigned_case_managers'])) {
                $d['assigned_case_managers'] = [];
            }
            if (!empty($d['follow_ups']) && is_string($d['follow_ups'])) {
                $decodedFus = json_decode($d['follow_ups'], true);
                $d['follow_ups'] = is_array($decodedFus) ? $decodedFus : [];
            } else if (empty($d['follow_ups']) || !is_array($d['follow_ups'])) {
                $d['follow_ups'] = [];
            }
            return $d;
        }, $pdo->query("SELECT * FROM disputes ORDER BY id ASC")->fetchAll());

        // Payments
        $payments = array_map(function($p) {
            $p['id'] = (int)$p['id'];
            $p['claim_id'] = !empty($p['claim_id']) ? (int)$p['claim_id'] : null;
            $p['candidate_id'] = !empty($p['candidate_id']) ? (int)$p['candidate_id'] : null;
            $p['amount_paid_bhd'] = (float)$p['amount_paid_bhd'];
            if (!empty($p['attachments']) && is_string($p['attachments'])) {
                $decoded = json_decode($p['attachments'], true);
                $p['attachments'] = is_array($decoded) ? $decoded : [];
            } else if (empty($p['attachments']) || !is_array($p['attachments'])) {
                $p['attachments'] = [];
            }
            return $p;
        }, $pdo->query("SELECT * FROM payments ORDER BY id ASC")->fetchAll());

        // Audit Logs
        $auditLogs = array_map(function($a) {
            $a['id'] = (int)$a['id'];
            $a['user_id'] = $a['user_id'] !== null ? (int)$a['user_id'] : null;
            $a['entity_id'] = $a['entity_id'] !== null ? (int)$a['entity_id'] : null;
            return $a;
        }, $pdo->query("SELECT * FROM audit_logs ORDER BY id ASC")->fetchAll());

        // Jobs
        try {
            $jobs = array_map(function($j) {
                $j['id'] = (int)$j['id'];
                $j['salary_offered_bhd'] = (float)$j['salary_offered_bhd'];
                $j['vacancies_count'] = (int)$j['vacancies_count'];
                if (!empty($j['assigned_case_managers'])) {
                    $decoded = is_string($j['assigned_case_managers']) ? json_decode($j['assigned_case_managers'], true) : $j['assigned_case_managers'];
                    $j['assigned_case_managers'] = is_array($decoded) ? $decoded : [];
                } else {
                    $j['assigned_case_managers'] = [];
                }
                if (!empty($j['assigned_candidates'])) {
                    $decodedCand = is_string($j['assigned_candidates']) ? json_decode($j['assigned_candidates'], true) : $j['assigned_candidates'];
                    $j['assigned_candidates'] = is_array($decodedCand) ? $decodedCand : [];
                } else {
                    $j['assigned_candidates'] = [];
                }
                return $j;
            }, $pdo->query("SELECT * FROM jobs ORDER BY id ASC")->fetchAll());
        } catch (Exception $e) {
            $jobs = [];
        }

        if (empty($jobs) && file_exists(self::$storeFile)) {
            $jsonRaw = json_decode(file_get_contents(self::$storeFile), true);
            if (!empty($jsonRaw['jobs'])) {
                $jobs = $jsonRaw['jobs'];
                self::saveJobsToMySQL($pdo, $jobs);
            }
        }

        // Checklist Masters
        try {
            $checklistMasters = array_map(function($c) {
                $c['id'] = (int)$c['id'];
                $c['weight'] = (int)$c['weight'];
                $c['is_mandatory'] = (int)$c['is_mandatory'];
                $c['display_order'] = (int)$c['display_order'];
                $c['is_active'] = (int)$c['is_active'];
                return $c;
            }, $pdo->query("SELECT * FROM checklist_masters ORDER BY display_order ASC, id ASC")->fetchAll());
        } catch (Exception $e) {
            $checklistMasters = [];
        }

        if (empty($checklistMasters) && file_exists(self::$storeFile)) {
            $jsonRaw = json_decode(file_get_contents(self::$storeFile), true);
            if (!empty($jsonRaw['checklist_masters'])) {
                $checklistMasters = $jsonRaw['checklist_masters'];
                self::saveChecklistMastersToMySQL($pdo, $checklistMasters);
            }
        }
        if (empty($checklistMasters)) {
            $checklistMasters = \App\Models\ChecklistMaster::getDefaultItems();
            self::saveChecklistMastersToMySQL($pdo, $checklistMasters);
        }

        // Document Categories
        try {
            $docCategories = array_map(function($c) {
                $c['id'] = (int)$c['id'];
                $c['is_mandatory'] = (int)$c['is_mandatory'];
                $c['display_order'] = (int)$c['display_order'];
                $c['is_active'] = (int)$c['is_active'];
                return $c;
            }, $pdo->query("SELECT * FROM document_categories ORDER BY display_order ASC, id ASC")->fetchAll());
        } catch (Exception $e) {
            $docCategories = [];
        }

        if (empty($docCategories) && file_exists(self::$storeFile)) {
            $jsonRaw = json_decode(file_get_contents(self::$storeFile), true);
            if (!empty($jsonRaw['document_categories'])) {
                $docCategories = $jsonRaw['document_categories'];
                self::saveDocumentCategoriesToMySQL($pdo, $docCategories);
            }
        }
        if (empty($docCategories)) {
            $docCategories = \App\Models\DocumentCategory::getDefaultCategories();
            self::saveDocumentCategoriesToMySQL($pdo, $docCategories);
        }

        // Events
        try {
            $events = array_map(function($ev) {
                $ev['id'] = (int)$ev['id'];
                $ev['created_by'] = $ev['created_by'] !== null ? (int)$ev['created_by'] : null;
                return $ev;
            }, $pdo->query("SELECT * FROM events ORDER BY event_date DESC, id DESC")->fetchAll());
        } catch (Exception $e) {
            $events = [];
        }

        if (empty($events) && file_exists(self::$storeFile)) {
            $jsonRaw = json_decode(file_get_contents(self::$storeFile), true);
            if (!empty($jsonRaw['events'])) {
                $events = $jsonRaw['events'];
                self::saveEventsToMySQL($pdo, $events);
            }
        }
        if (empty($events)) {
            $events = self::getDefaultEvents();
            self::saveEventsToMySQL($pdo, $events);
        }

        // Event Attendees
        try {
            $eventAttendees = array_map(function($ea) {
                $ea['id'] = (int)$ea['id'];
                $ea['event_id'] = (int)$ea['event_id'];
                $ea['candidate_id'] = (int)$ea['candidate_id'];
                return $ea;
            }, $pdo->query("SELECT * FROM event_attendees ORDER BY id DESC")->fetchAll());
        } catch (Exception $e) {
            $eventAttendees = [];
        }

        if (empty($eventAttendees) && file_exists(self::$storeFile)) {
            $jsonRaw = json_decode(file_get_contents(self::$storeFile), true);
            if (!empty($jsonRaw['event_attendees'])) {
                $eventAttendees = $jsonRaw['event_attendees'];
                self::saveEventAttendeesToMySQL($pdo, $eventAttendees);
            }
        }

        // Job Interviews
        try {
            $jobInterviews = array_map(function($ji) {
                $ji['id'] = (int)$ji['id'];
                $ji['job_id'] = (int)$ji['job_id'];
                $ji['created_by'] = $ji['created_by'] !== null ? (int)$ji['created_by'] : null;
                return $ji;
            }, $pdo->query("SELECT * FROM job_interviews ORDER BY interview_date DESC, id DESC")->fetchAll());
        } catch (Exception $e) {
            $jobInterviews = [];
        }

        if (empty($jobInterviews) && file_exists(self::$storeFile)) {
            $jsonRaw = json_decode(file_get_contents(self::$storeFile), true);
            if (!empty($jsonRaw['job_interviews'])) {
                $jobInterviews = $jsonRaw['job_interviews'];
                self::saveInterviewsToMySQL($pdo, $jobInterviews);
            }
        }
        if (empty($jobInterviews)) {
            $jobInterviews = self::getDefaultInterviews();
            self::saveInterviewsToMySQL($pdo, $jobInterviews);
        }

        // Job Interview Candidates
        try {
            $interviewCandidates = array_map(function($jic) {
                $jic['id'] = (int)$jic['id'];
                $jic['interview_id'] = (int)$jic['interview_id'];
                $jic['candidate_id'] = (int)$jic['candidate_id'];
                return $jic;
            }, $pdo->query("SELECT * FROM job_interview_candidates ORDER BY id DESC")->fetchAll());
        } catch (Exception $e) {
            $interviewCandidates = [];
        }

        if (empty($interviewCandidates) && file_exists(self::$storeFile)) {
            $jsonRaw = json_decode(file_get_contents(self::$storeFile), true);
            if (!empty($jsonRaw['job_interview_candidates'])) {
                $interviewCandidates = $jsonRaw['job_interview_candidates'];
                self::saveInterviewCandidatesToMySQL($pdo, $interviewCandidates);
            }
        }
        if (empty($interviewCandidates)) {
            $interviewCandidates = self::getDefaultInterviewCandidates();
            self::saveInterviewCandidatesToMySQL($pdo, $interviewCandidates);
        }

        return [
            'settings'                 => $settings,
            'users'                    => $users,
            'candidates'               => $candidates,
            'jobs'                     => $jobs,
            'checklist_masters'        => $checklistMasters,
            'document_categories'      => $docCategories,
            'events'                   => $events,
            'event_attendees'          => $eventAttendees,
            'job_interviews'           => $jobInterviews,
            'job_interview_candidates' => $interviewCandidates,
            'milestones'               => $milestones,
            'claims'                   => $claims,
            'disputes'                 => $disputes,
            'payments'                 => $payments,
            'invoices'                 => self::loadInvoicesFromMySQL($pdo),
            'audit_logs'               => $auditLogs
        ];
    }

    private static function ensureInvoicesTable(PDO $pdo): void {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS `invoices` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `invoice_no` VARCHAR(64) NOT NULL UNIQUE,
                `invoice_date` DATE NOT NULL,
                `due_date` DATE NULL,
                `company_name` VARCHAR(191) NULL,
                `total_amount_bhd` DECIMAL(12, 3) NOT NULL DEFAULT 0.000,
                `status` VARCHAR(32) NOT NULL DEFAULT 'issued',
                `generation_count` INT NOT NULL DEFAULT 1,
                `notes` TEXT NULL,
                `items` LONGTEXT NULL,
                `claim_ids` LONGTEXT NULL,
                `created_by` VARCHAR(150) NULL,
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        ");
        try {
            $col = $pdo->query("SHOW COLUMNS FROM `invoices` LIKE 'generation_count'")->fetch();
            if (!$col) {
                $pdo->exec("ALTER TABLE `invoices` ADD COLUMN `generation_count` INT NOT NULL DEFAULT 1 AFTER `status`");
            }
        } catch (\Throwable $e) {}
    }

    private static function loadInvoicesFromMySQL(PDO $pdo): array {
        try {
            self::ensureInvoicesTable($pdo);
            $rows = $pdo->query("SELECT * FROM invoices ORDER BY id DESC")->fetchAll();
            return array_map(function ($inv) {
                $inv['id'] = (int)$inv['id'];
                $inv['total_amount_bhd'] = (float)($inv['total_amount_bhd'] ?? 0);
                if (!empty($inv['items']) && is_string($inv['items'])) {
                    $dec = json_decode($inv['items'], true);
                    $inv['items'] = is_array($dec) ? $dec : [];
                } else {
                    $inv['items'] = [];
                }
                if (!empty($inv['claim_ids']) && is_string($inv['claim_ids'])) {
                    $decIds = json_decode($inv['claim_ids'], true);
                    $inv['claim_ids'] = is_array($decIds) ? $decIds : [];
                } else {
                    $inv['claim_ids'] = [];
                }
                return $inv;
            }, $rows);
        } catch (Exception $e) {
            return [];
        }
    }

    private static function saveInvoicesToMySQL(PDO $pdo, array $invoices): void {
        try {
            if (empty($invoices)) {
                $pdo->exec("DELETE FROM invoices");
                return;
            }
            $keepIds = array_values(array_filter(array_map(fn($inv) => (int)($inv['id'] ?? 0), $invoices)));
            if (!empty($keepIds)) {
                $ph = implode(',', array_fill(0, count($keepIds), '?'));
                $pdo->prepare("DELETE FROM invoices WHERE id NOT IN ($ph)")->execute($keepIds);
            }
            $stmt = $pdo->prepare("INSERT INTO invoices (id, invoice_no, invoice_date, due_date, company_name, total_amount_bhd, status, generation_count, notes, items, claim_ids, created_by, created_at)
                VALUES (:id, :invoice_no, :invoice_date, :due_date, :company_name, :total_amount_bhd, :status, :generation_count, :notes, :items, :claim_ids, :created_by, :created_at)
                ON DUPLICATE KEY UPDATE
                    invoice_date = VALUES(invoice_date),
                    due_date = VALUES(due_date),
                    company_name = VALUES(company_name),
                    total_amount_bhd = VALUES(total_amount_bhd),
                    status = VALUES(status),
                    generation_count = VALUES(generation_count),
                    notes = VALUES(notes),
                    items = VALUES(items),
                    claim_ids = VALUES(claim_ids)");
            foreach ($invoices as $inv) {
                $stmt->execute([
                    ':id'               => (int)$inv['id'],
                    ':invoice_no'       => $inv['invoice_no'] ?? ('INV-' . $inv['id']),
                    ':invoice_date'     => !empty($inv['invoice_date']) ? $inv['invoice_date'] : date('Y-m-d'),
                    ':due_date'         => !empty($inv['due_date']) ? $inv['due_date'] : null,
                    ':company_name'     => $inv['company_name'] ?? null,
                    ':total_amount_bhd' => (float)($inv['total_amount_bhd'] ?? 0),
                    ':status'           => $inv['status'] ?? 'issued',
                    ':generation_count' => max(1, (int)($inv['generation_count'] ?? 1)),
                    ':notes'            => $inv['notes'] ?? '',
                    ':items'            => json_encode($inv['items'] ?? [], JSON_UNESCAPED_UNICODE),
                    ':claim_ids'        => json_encode($inv['claim_ids'] ?? [], JSON_UNESCAPED_UNICODE),
                    ':created_by'       => $inv['created_by'] ?? 'System',
                    ':created_at'       => $inv['created_at'] ?? date('Y-m-d H:i:s')
                ]);
            }
        } catch (Exception $e) {
            error_log("saveInvoicesToMySQL Error: " . $e->getMessage());
        }
    }

    public static function getDefaultEvents(): array {
        return [
            [
                'id' => 1,
                'event_code' => 'EVT-TRN-26001',
                'module_type' => 'training',
                'title' => 'Bahrain National Workforce Readiness & Technical Skills Workshop',
                'event_date' => date('Y-m-d', strtotime('+7 days')),
                'event_time' => '09:00 AM - 01:00 PM',
                'location' => 'Training Center - Bahrain Polytechnic Hall 3',
                'remarks' => 'Intensive professional onboarding and compliance preparation for registered talent pool candidates.',
                'status' => 'active',
                'created_by' => 1,
                'created_at' => date('Y-m-d H:i:s'),
                'updated_at' => date('Y-m-d H:i:s')
            ],
            [
                'id' => 2,
                'event_code' => 'EVT-CF-26001',
                'module_type' => 'career_fair',
                'title' => 'Kingdom Employment & Private Sector Placement Career Fair 2026',
                'event_date' => date('Y-m-d', strtotime('+14 days')),
                'event_time' => '10:00 AM - 04:00 PM',
                'location' => 'Bahrain International Exhibition & Convention Centre (BIECC)',
                'remarks' => 'Direct walk-in candidate registrations and corporate employer interviews.',
                'status' => 'active',
                'created_by' => 1,
                'created_at' => date('Y-m-d H:i:s'),
                'updated_at' => date('Y-m-d H:i:s')
            ]
        ];
    }

    public static function getDefaultInterviews(): array {
        return [
            [
                'id'              => 1,
                'interview_code'  => 'INT-2026-001',
                'job_id'          => 1, // QC Laboratory Analyst at BAHRAIN PHARMA
                'interview_date'  => date('Y-m-d', strtotime('+3 days')),
                'interview_time'  => '10:00 AM',
                'location'        => 'Bahrain Pharma HQ - Plant 2, Hidd Industrial Area',
                'remarks'         => 'Technical evaluation and lab safety compliance test. Please bring original degree certificate.',
                'status'          => 'scheduled',
                'created_by'      => 1,
                'created_by_name' => 'Super Administrator',
                'created_at'      => date('Y-m-d 09:00:00')
            ],
            [
                'id'              => 2,
                'interview_code'  => 'INT-2026-002',
                'job_id'          => 2, // Graphic Designer at CENTRE POINT COLOUR
                'interview_date'  => date('Y-m-d', strtotime('-2 days')),
                'interview_time'  => '11:30 AM',
                'location'        => 'Enma Mall Ministry Job Center - Interview Room 1',
                'remarks'         => 'Portfolio presentation and practical design test (InDesign / Photoshop).',
                'status'          => 'completed',
                'created_by'      => 4,
                'created_by_name' => 'Meaad Al-Alawi',
                'created_at'      => date('Y-m-d 10:00:00', strtotime('-3 days'))
            ]
        ];
    }

    public static function getDefaultInterviewCandidates(): array {
        return [
            [
                'id'              => 1,
                'interview_id'    => 1,
                'candidate_id'    => 3, // TANU
                'status'          => 'scheduled',
                'remarks'         => 'Candidate shortlisted based on BSc Degree match. Notified via phone and SMS.',
                'attended_at'     => null,
                'updated_by_name' => 'Super Administrator',
                'created_at'      => date('Y-m-d 09:15:00')
            ],
            [
                'id'              => 2,
                'interview_id'    => 2,
                'candidate_id'    => 2, // Fatima
                'status'          => 'passed',
                'remarks'         => 'Demonstrated excellent graphic portfolio and prepress knowledge. Approved for wage subsidy placement offer.',
                'attended_at'     => date('Y-m-d 12:15:00', strtotime('-2 days')),
                'updated_by_name' => 'Meaad Al-Alawi',
                'created_at'      => date('Y-m-d 10:30:00', strtotime('-3 days'))
            ],
            [
                'id'              => 3,
                'interview_id'    => 2,
                'candidate_id'    => 6, // Noor
                'status'          => 'attended',
                'remarks'         => 'Attended interview. Portfolio under secondary review by production supervisor.',
                'attended_at'     => date('Y-m-d 12:45:00', strtotime('-2 days')),
                'updated_by_name' => 'Meaad Al-Alawi',
                'created_at'      => date('Y-m-d 10:30:00', strtotime('-3 days'))
            ]
        ];
    }

    private static function saveJobsToMySQL(PDO $pdo, array $jobs): void {
        try {
            $stmt = $pdo->prepare("INSERT INTO jobs (id, job_code, job_title, company_name, employer_cr, department, salary_offered_bhd, vacancies_count, status, requirements, description, assigned_case_managers, assigned_candidates, created_at)
                VALUES (:id, :job_code, :job_title, :company_name, :employer_cr, :department, :salary_offered_bhd, :vacancies_count, :status, :requirements, :description, :assigned_case_managers, :assigned_candidates, :created_at)
                ON DUPLICATE KEY UPDATE
                    job_code = VALUES(job_code),
                    job_title = VALUES(job_title),
                    company_name = VALUES(company_name),
                    employer_cr = VALUES(employer_cr),
                    department = VALUES(department),
                    salary_offered_bhd = VALUES(salary_offered_bhd),
                    vacancies_count = VALUES(vacancies_count),
                    status = VALUES(status),
                    requirements = VALUES(requirements),
                    description = VALUES(description),
                    assigned_case_managers = VALUES(assigned_case_managers),
                    assigned_candidates = VALUES(assigned_candidates)");

            foreach ($jobs as $j) {
                $status = strtolower(trim($j['status'] ?? 'active'));
                if ($status === 'open') $status = 'active';
                if (!in_array($status, ['active', 'filled', 'closed'])) $status = 'active';

                $salary = (float)($j['salary_offered_bhd'] ?? $j['salary_bhd'] ?? 500.0);
                $vacancies = max(1, (int)($j['vacancies_count'] ?? 1));
                $code = !empty($j['job_code']) ? trim($j['job_code']) : ('JOB-' . date('Y') . '-' . sprintf('%03d', (int)$j['id']));

                $assignedCms = $j['assigned_case_managers'] ?? [];
                $cmsJson = !empty($assignedCms) ? (is_string($assignedCms) ? $assignedCms : json_encode($assignedCms, JSON_UNESCAPED_UNICODE)) : null;

                $assignedCands = $j['assigned_candidates'] ?? [];
                $candsJson = !empty($assignedCands) ? (is_string($assignedCands) ? $assignedCands : json_encode($assignedCands, JSON_UNESCAPED_UNICODE)) : null;

                $stmt->execute([
                    ':id' => (int)$j['id'],
                    ':job_code' => $code,
                    ':job_title' => trim($j['job_title'] ?? $j['position_title'] ?? 'Job Position'),
                    ':company_name' => trim($j['company_name'] ?? 'Employer'),
                    ':employer_cr' => $j['employer_cr'] ?? '',
                    ':department' => $j['department'] ?? 'General',
                    ':salary_offered_bhd' => $salary,
                    ':vacancies_count' => $vacancies,
                    ':status' => $status,
                    ':requirements' => $j['requirements'] ?? '',
                    ':description' => $j['description'] ?? '',
                    ':assigned_case_managers' => $cmsJson,
                    ':assigned_candidates' => $candsJson,
                    ':created_at' => $j['created_at'] ?? date('Y-m-d H:i:s')
                ]);
            }
        } catch (Exception $e) {
            error_log("saveJobsToMySQL Error: " . $e->getMessage());
        }
    }

    private static function saveChecklistMastersToMySQL(PDO $pdo, array $items): void {
        try {
            $stmt = $pdo->prepare("INSERT INTO checklist_masters (id, code, title, description, category, weight, is_mandatory, display_order, is_active, created_at)
                VALUES (:id, :code, :title, :description, :category, :weight, :is_mandatory, :display_order, :is_active, :created_at)
                ON DUPLICATE KEY UPDATE
                    title = VALUES(title),
                    description = VALUES(description),
                    category = VALUES(category),
                    weight = VALUES(weight),
                    is_mandatory = VALUES(is_mandatory),
                    display_order = VALUES(display_order),
                    is_active = VALUES(is_active)");

            foreach ($items as $item) {
                $stmt->execute([
                    ':id'            => (int)$item['id'],
                    ':code'          => $item['code'],
                    ':title'         => $item['title'],
                    ':description'   => $item['description'] ?? '',
                    ':category'      => $item['category'] ?? 'Identity & Legal',
                    ':weight'        => (int)($item['weight'] ?? 10),
                    ':is_mandatory'  => !empty($item['is_mandatory']) ? 1 : 0,
                    ':display_order' => (int)($item['display_order'] ?? 1),
                    ':is_active'     => !empty($item['is_active']) ? 1 : 0,
                    ':created_at'    => $item['created_at'] ?? date('Y-m-d H:i:s')
                ]);
            }
        } catch (Exception $e) {
            // Ignore error
        }
    }

    private static function saveDocumentCategoriesToMySQL(PDO $pdo, array $items): void {
        try {
            $stmt = $pdo->prepare("INSERT INTO document_categories (id, code, name, icon, description, is_mandatory, display_order, is_active, created_at)
                VALUES (:id, :code, :name, :icon, :description, :is_mandatory, :display_order, :is_active, :created_at)
                ON DUPLICATE KEY UPDATE
                    name = VALUES(name),
                    icon = VALUES(icon),
                    description = VALUES(description),
                    is_mandatory = VALUES(is_mandatory),
                    display_order = VALUES(display_order),
                    is_active = VALUES(is_active)");

            foreach ($items as $item) {
                $stmt->execute([
                    ':id'            => (int)$item['id'],
                    ':code'          => $item['code'],
                    ':name'          => $item['name'],
                    ':icon'          => $item['icon'] ?? '📄',
                    ':description'   => $item['description'] ?? '',
                    ':is_mandatory'  => !empty($item['is_mandatory']) ? 1 : 0,
                    ':display_order' => (int)($item['display_order'] ?? 1),
                    ':is_active'     => !empty($item['is_active']) ? 1 : 0,
                    ':created_at'    => $item['created_at'] ?? date('Y-m-d H:i:s')
                ]);
            }
        } catch (Exception $e) {
            // Ignore error
        }
    }

    private static function ensureAuditLogsTable(PDO $pdo): void {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS `audit_logs` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `user_id` INT NULL,
                `username` VARCHAR(64) NOT NULL,
                `user_full_name` VARCHAR(128) NULL,
                `role` VARCHAR(32) NOT NULL,
                `action` VARCHAR(64) NOT NULL,
                `entity_type` VARCHAR(64) NOT NULL,
                `entity_id` INT NULL,
                `entity_ref` VARCHAR(64) NULL,
                `details` TEXT NULL,
                `ip_address` VARCHAR(45) NULL,
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX `idx_audit_action` (`action`),
                INDEX `idx_audit_user` (`user_id`),
                INDEX `idx_audit_created` (`created_at`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        ");
        try {
            $stmt = $pdo->query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'audit_logs'");
            $cols = array_map('strtolower', array_column($stmt->fetchAll(), 'COLUMN_NAME'));
            if (!in_array('user_full_name', $cols, true)) {
                $pdo->exec("ALTER TABLE audit_logs ADD COLUMN user_full_name VARCHAR(128) NULL AFTER username");
            }
            if (!in_array('entity_ref', $cols, true)) {
                $pdo->exec("ALTER TABLE audit_logs ADD COLUMN entity_ref VARCHAR(64) NULL AFTER entity_id");
            }
        } catch (Exception $e) {
            // Ignore
        }
    }

    private static function saveAuditLogsToMySQL(PDO $pdo, array $logs): void {
        try {
            $stmt = $pdo->prepare("INSERT INTO audit_logs (id, user_id, username, user_full_name, role, action, entity_type, entity_id, entity_ref, details, ip_address, created_at)
                VALUES (:id, :user_id, :username, :user_full_name, :role, :action, :entity_type, :entity_id, :entity_ref, :details, :ip_address, :created_at)
                ON DUPLICATE KEY UPDATE
                    details = VALUES(details)");

            foreach ($logs as $l) {
                $stmt->execute([
                    ':id'             => (int)$l['id'],
                    ':user_id'        => !empty($l['user_id']) ? (int)$l['user_id'] : null,
                    ':username'       => $l['username'] ?? 'system',
                    ':user_full_name' => $l['user_full_name'] ?? ($l['username'] ?? 'System'),
                    ':role'           => $l['role'] ?? 'case_manager',
                    ':action'         => $l['action'] ?? 'AUDIT_LOG',
                    ':entity_type'    => $l['entity_type'] ?? 'system',
                    ':entity_id'      => !empty($l['entity_id']) ? (int)$l['entity_id'] : null,
                    ':entity_ref'     => $l['entity_ref'] ?? null,
                    ':details'        => $l['details'] ?? '',
                    ':ip_address'     => $l['ip_address'] ?? '127.0.0.1',
                    ':created_at'     => $l['created_at'] ?? date('Y-m-d H:i:s')
                ]);
            }
        } catch (Exception $e) {
            // Non-fatal
        }
    }

    /**
     * Persist store changes to live MySQL tables with relational integrity
     */
    private static function saveStoreToMySQL(array $data): void {
        $pdo = self::getConnection();
        if (!$pdo) return;

        $pdo->beginTransaction();
        try {
            // 1. Settings
            if (!empty($data['settings']) && is_array($data['settings'])) {
                $stmt = $pdo->prepare("INSERT INTO settings (setting_key, setting_value, category) VALUES (:k, :v, 'general') ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)");
                foreach ($data['settings'] as $k => $v) {
                    $stmt->execute([':k' => (string)$k, ':v' => (string)$v]);
                }
            }

            // 2. Users
            if (!empty($data['users']) && is_array($data['users'])) {
                $stmt = $pdo->prepare("INSERT INTO users (id, username, email, password_hash, full_name, role, case_manager_code, phone, is_active, created_at)
                    VALUES (:id, :username, :email, :password_hash, :full_name, :role, :case_manager_code, :phone, :is_active, :created_at)
                    ON DUPLICATE KEY UPDATE
                        username = VALUES(username),
                        email = VALUES(email),
                        password_hash = VALUES(password_hash),
                        full_name = VALUES(full_name),
                        role = VALUES(role),
                        case_manager_code = VALUES(case_manager_code),
                        phone = VALUES(phone),
                        is_active = VALUES(is_active)");

                foreach ($data['users'] as $u) {
                    $stmt->execute([
                        ':id' => (int)$u['id'],
                        ':username' => $u['username'],
                        ':email' => $u['email'] ?? ($u['username'] . '@sandslab.bh'),
                        ':password_hash' => $u['password_hash'] ?? '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
                        ':full_name' => $u['full_name'] ?? $u['username'],
                        ':role' => $u['role'] ?? 'case_manager',
                        ':case_manager_code' => $u['case_manager_code'] ?? null,
                        ':phone' => $u['phone'] ?? null,
                        ':is_active' => isset($u['is_active']) ? (int)$u['is_active'] : 1,
                        ':created_at' => $u['created_at'] ?? date('Y-m-d H:i:s')
                    ]);
                }
            }

            // 3. Candidates
            if (!empty($data['candidates']) && is_array($data['candidates'])) {
                $stmt = $pdo->prepare("INSERT INTO candidates (id, ref_no, full_name, cpr_no, phone, email, gender, education, date_of_birth, registration_date, last_renewal_date, renewals_count, renewal_history, status, salary_bhd, position_title, employee_type, company_name, employer_cr, mol_certified, long_mol, joining_date, case_manager_id, case_manager_name, assigned_case_managers, hot_lists, center, notes, comments, remarks, documents, job_id, job_code, checklist_completion_pct, checklist_items, approved_by_job_center, job_center_approved_at, job_center_approved_by, approved_by_tamkeen, tamkeen_approval_date, tamkeen_approval_notes, tamkeen_approved_by, tamkeen_approved_at, created_at)
                    VALUES (:id, :ref_no, :full_name, :cpr_no, :phone, :email, :gender, :education, :date_of_birth, :registration_date, :last_renewal_date, :renewals_count, :renewal_history, :status, :salary_bhd, :position_title, :employee_type, :company_name, :employer_cr, :mol_certified, :long_mol, :joining_date, :case_manager_id, :case_manager_name, :assigned_case_managers, :hot_lists, :center, :notes, :comments, :remarks, :documents, :job_id, :job_code, :checklist_completion_pct, :checklist_items, :approved_by_job_center, :job_center_approved_at, :job_center_approved_by, :approved_by_tamkeen, :tamkeen_approval_date, :tamkeen_approval_notes, :tamkeen_approved_by, :tamkeen_approved_at, :created_at)
                    ON DUPLICATE KEY UPDATE
                        ref_no = VALUES(ref_no),
                        full_name = VALUES(full_name),
                        cpr_no = VALUES(cpr_no),
                        phone = VALUES(phone),
                        email = VALUES(email),
                        gender = VALUES(gender),
                        education = VALUES(education),
                        date_of_birth = VALUES(date_of_birth),
                        registration_date = VALUES(registration_date),
                        last_renewal_date = VALUES(last_renewal_date),
                        renewals_count = VALUES(renewals_count),
                        renewal_history = VALUES(renewal_history),
                        status = VALUES(status),
                        salary_bhd = VALUES(salary_bhd),
                        position_title = VALUES(position_title),
                        employee_type = VALUES(employee_type),
                        company_name = VALUES(company_name),
                        employer_cr = VALUES(employer_cr),
                        mol_certified = VALUES(mol_certified),
                        long_mol = VALUES(long_mol),
                        joining_date = VALUES(joining_date),
                        case_manager_id = VALUES(case_manager_id),
                        case_manager_name = VALUES(case_manager_name),
                        assigned_case_managers = VALUES(assigned_case_managers),
                        hot_lists = VALUES(hot_lists),
                        center = VALUES(center),
                        notes = VALUES(notes),
                        comments = VALUES(comments),
                        remarks = VALUES(remarks),
                        documents = VALUES(documents),
                        job_id = VALUES(job_id),
                        job_code = VALUES(job_code),
                        checklist_completion_pct = VALUES(checklist_completion_pct),
                        checklist_items = VALUES(checklist_items),
                        approved_by_job_center = VALUES(approved_by_job_center),
                        job_center_approved_at = VALUES(job_center_approved_at),
                        job_center_approved_by = VALUES(job_center_approved_by),
                        approved_by_tamkeen = VALUES(approved_by_tamkeen),
                        tamkeen_approval_date = VALUES(tamkeen_approval_date),
                        tamkeen_approval_notes = VALUES(tamkeen_approval_notes),
                        tamkeen_approved_by = VALUES(tamkeen_approved_by),
                        tamkeen_approved_at = VALUES(tamkeen_approved_at)");

                foreach ($data['candidates'] as $c) {
                    $docsJson = !empty($c['documents']) ? (is_string($c['documents']) ? $c['documents'] : json_encode($c['documents'], JSON_UNESCAPED_UNICODE)) : '[]';
                    $chkItemsJson = !empty($c['checklist_items']) ? (is_string($c['checklist_items']) ? $c['checklist_items'] : json_encode($c['checklist_items'], JSON_UNESCAPED_UNICODE)) : '[]';
                    $stmt->execute([
                        ':id' => (int)$c['id'],
                        ':ref_no' => $c['ref_no'],
                        ':full_name' => $c['full_name'],
                        ':cpr_no' => $c['cpr_no'],
                        ':phone' => !empty($c['phone']) ? trim($c['phone']) : null,
                        ':email' => !empty($c['email']) ? trim($c['email']) : null,
                        ':gender' => $c['gender'] ?? 'Unspecified',
                        ':education' => $c['education'] ?? 'High School',
                        ':date_of_birth' => !empty($c['date_of_birth']) ? $c['date_of_birth'] : null,
                        ':registration_date' => $c['registration_date'] ?? $c['joining_date'] ?? date('Y-m-d'),
                        ':last_renewal_date' => !empty($c['last_renewal_date']) ? $c['last_renewal_date'] : null,
                        ':renewals_count' => (int)($c['renewals_count'] ?? 0),
                        ':renewal_history' => !empty($c['renewal_history']) ? (is_string($c['renewal_history']) ? $c['renewal_history'] : json_encode($c['renewal_history'], JSON_UNESCAPED_UNICODE)) : '[]',
                        ':status' => $c['status'] ?? 'registered',
                        ':salary_bhd' => (float)($c['salary_bhd'] ?? 0.0),
                        ':position_title' => $c['position_title'] ?? null,
                        ':employee_type' => $c['employee_type'] ?? 'Full-Time',
                        ':company_name' => $c['company_name'] ?? null,
                        ':employer_cr' => $c['employer_cr'] ?? null,
                        ':mol_certified' => $c['mol_certified'] ?? 'Yes',
                        ':long_mol' => $c['long_mol'] ?? 'No',
                        ':joining_date' => $c['joining_date'] ?? null,
                        ':case_manager_id' => !empty($c['case_manager_id']) ? (int)$c['case_manager_id'] : null,
                        ':case_manager_name' => $c['case_manager_name'] ?? 'Husain',
                        ':assigned_case_managers' => !empty($c['assigned_case_managers']) ? (is_string($c['assigned_case_managers']) ? $c['assigned_case_managers'] : json_encode($c['assigned_case_managers'], JSON_UNESCAPED_UNICODE)) : '[]',
                        ':hot_lists' => !empty($c['hot_lists']) ? (is_string($c['hot_lists']) ? $c['hot_lists'] : json_encode($c['hot_lists'], JSON_UNESCAPED_UNICODE)) : '[]',
                        ':center' => !empty($c['center']) ? $c['center'] : 'Enma Mall',
                        ':notes' => $c['notes'] ?? null,
                        ':comments' => $c['comments'] ?? null,
                        ':remarks' => $c['remarks'] ?? $c['notes'] ?? null,
                        ':documents' => $docsJson,
                        ':job_id' => !empty($c['job_id']) ? (int)$c['job_id'] : null,
                        ':job_code' => !empty($c['job_code']) ? $c['job_code'] : null,
                        ':checklist_completion_pct' => (int)($c['checklist_completion_pct'] ?? 0),
                        ':checklist_items' => $chkItemsJson,
                        ':approved_by_job_center' => $c['approved_by_job_center'] ?? 'Yes',
                        ':job_center_approved_at' => $c['job_center_approved_at'] ?? null,
                        ':job_center_approved_by' => $c['job_center_approved_by'] ?? null,
                        ':approved_by_tamkeen' => $c['approved_by_tamkeen'] ?? 'No',
                        ':tamkeen_approval_date' => $c['tamkeen_approval_date'] ?? null,
                        ':tamkeen_approval_notes' => $c['tamkeen_approval_notes'] ?? null,
                        ':tamkeen_approved_by' => $c['tamkeen_approved_by'] ?? null,
                        ':tamkeen_approved_at' => $c['tamkeen_approved_at'] ?? null,
                        ':created_at' => $c['created_at'] ?? date('Y-m-d H:i:s')
                    ]);
                }
            }

            // 4. Milestones
            if (!empty($data['milestones']) && is_array($data['milestones'])) {
                $stmt = $pdo->prepare("INSERT INTO milestones (id, candidate_id, milestone_type, milestone_title, due_date, status, alert_dispatched, created_at)
                    VALUES (:id, :candidate_id, :milestone_type, :milestone_title, :due_date, :status, :alert_dispatched, :created_at)
                    ON DUPLICATE KEY UPDATE
                        due_date = VALUES(due_date),
                        status = VALUES(status),
                        alert_dispatched = VALUES(alert_dispatched)");

                foreach ($data['milestones'] as $m) {
                    $stmt->execute([
                        ':id' => (int)$m['id'],
                        ':candidate_id' => (int)$m['candidate_id'],
                        ':milestone_type' => $m['milestone_type'],
                        ':milestone_title' => $m['milestone_title'],
                        ':due_date' => $m['due_date'],
                        ':status' => $m['status'] ?? 'upcoming',
                        ':alert_dispatched' => isset($m['alert_dispatched']) ? (int)$m['alert_dispatched'] : 0,
                        ':created_at' => $m['created_at'] ?? date('Y-m-d H:i:s')
                    ]);
                }
            }

            // 5. Claims
            if (!empty($data['claims']) && is_array($data['claims'])) {
                $stmt = $pdo->prepare("INSERT INTO claims (id, claim_ref, candidate_id, milestone_id, claim_type, claim_amount_bhd, company_claim_amount_bhd, difference_amount_bhd, status, claim_date, case_manager_id, case_manager_name, remarks, created_at)
                    VALUES (:id, :claim_ref, :candidate_id, :milestone_id, :claim_type, :claim_amount_bhd, :company_claim_amount_bhd, :difference_amount_bhd, :status, :claim_date, :case_manager_id, :case_manager_name, :remarks, :created_at)
                    ON DUPLICATE KEY UPDATE
                        claim_amount_bhd = VALUES(claim_amount_bhd),
                        company_claim_amount_bhd = VALUES(company_claim_amount_bhd),
                        difference_amount_bhd = VALUES(difference_amount_bhd),
                        status = VALUES(status),
                        remarks = VALUES(remarks)");

                foreach ($data['claims'] as $cl) {
                    $mId = !empty($cl['milestone_id']) ? (int)$cl['milestone_id'] : null;
                    $type = $cl['claim_type'] ?? 'placement';
                    if ($type === 'initial_placement') $type = 'placement';
                    if ($type === 'probation_completion' || $type === 'retention_6m') $type = '180_days';
                    if ($type === 'year_completion' || $type === 'retention_12m') $type = '365_days';
                    if (!in_array($type, ['placement', '180_days', '365_days', 'additional'])) $type = 'placement';

                    $claimAmt = (float)($cl['claim_amount_bhd'] ?? 0);
                    $compAmt = isset($cl['company_claim_amount_bhd']) && $cl['company_claim_amount_bhd'] !== null
                        ? (float)$cl['company_claim_amount_bhd']
                        : $claimAmt;
                    $diffAmt = isset($cl['difference_amount_bhd']) && $cl['difference_amount_bhd'] !== null
                        ? (float)$cl['difference_amount_bhd']
                        : round($compAmt - $claimAmt, 3);

                    $stmt->execute([
                        ':id' => (int)$cl['id'],
                        ':claim_ref' => $cl['claim_ref'],
                        ':candidate_id' => (int)$cl['candidate_id'],
                        ':milestone_id' => $mId,
                        ':claim_type' => $type,
                        ':claim_amount_bhd' => $claimAmt,
                        ':company_claim_amount_bhd' => $compAmt,
                        ':difference_amount_bhd' => $diffAmt,
                        ':status' => $cl['status'] ?? 'undisputed',
                        ':claim_date' => $cl['claim_date'] ?? date('Y-m-d'),
                        ':case_manager_id' => !empty($cl['case_manager_id']) ? (int)$cl['case_manager_id'] : null,
                        ':case_manager_name' => $cl['case_manager_name'] ?? 'Husain',
                        ':remarks' => $cl['remarks'] ?? null,
                        ':created_at' => $cl['created_at'] ?? date('Y-m-d H:i:s')
                    ]);
                }
            }

            // 6. Disputes
            if (!empty($data['disputes']) && is_array($data['disputes'])) {
                $stmt = $pdo->prepare("INSERT INTO disputes (id, claim_id, milestone_id, candidate_id, dispute_category, dispute_reason, dispute_date, status, resolution_notes, remarks, attachments, assigned_case_managers, follow_ups, reinstated_date, terminated_date, handled_by_user_id, created_at)
                    VALUES (:id, :claim_id, :milestone_id, :candidate_id, :dispute_category, :dispute_reason, :dispute_date, :status, :resolution_notes, :remarks, :attachments, :assigned_case_managers, :follow_ups, :reinstated_date, :terminated_date, :handled_by_user_id, :created_at)
                    ON DUPLICATE KEY UPDATE
                        milestone_id = VALUES(milestone_id),
                        candidate_id = VALUES(candidate_id),
                        dispute_category = VALUES(dispute_category),
                        dispute_reason = VALUES(dispute_reason),
                        dispute_date = VALUES(dispute_date),
                        status = VALUES(status),
                        resolution_notes = VALUES(resolution_notes),
                        remarks = VALUES(remarks),
                        attachments = VALUES(attachments),
                        assigned_case_managers = VALUES(assigned_case_managers),
                        follow_ups = VALUES(follow_ups),
                        reinstated_date = VALUES(reinstated_date),
                        terminated_date = VALUES(terminated_date)");

                foreach ($data['disputes'] as $d) {
                    $dispAttachments = null;
                    if (!empty($d['attachments'])) {
                        $dispAttachments = is_string($d['attachments']) ? $d['attachments'] : json_encode($d['attachments'], JSON_UNESCAPED_UNICODE);
                    }
                    $dispAssignedCms = null;
                    if (!empty($d['assigned_case_managers'])) {
                        $dispAssignedCms = is_string($d['assigned_case_managers']) ? $d['assigned_case_managers'] : json_encode($d['assigned_case_managers'], JSON_UNESCAPED_UNICODE);
                    }
                    $dispFollowUps = null;
                    if (!empty($d['follow_ups'])) {
                        $dispFollowUps = is_string($d['follow_ups']) ? $d['follow_ups'] : json_encode($d['follow_ups'], JSON_UNESCAPED_UNICODE);
                    }
                    $stmt->execute([
                        ':id' => (int)$d['id'],
                        ':claim_id' => (int)$d['claim_id'],
                        ':milestone_id' => !empty($d['milestone_id']) ? (int)$d['milestone_id'] : null,
                        ':candidate_id' => !empty($d['candidate_id']) ? (int)$d['candidate_id'] : null,
                        ':dispute_category' => $d['dispute_category'],
                        ':dispute_reason' => $d['dispute_reason'],
                        ':dispute_date' => $d['dispute_date'],
                        ':status' => $d['status'] ?? 'active_dispute',
                        ':resolution_notes' => $d['resolution_notes'] ?? null,
                        ':remarks' => $d['remarks'] ?? null,
                        ':attachments' => $dispAttachments,
                        ':assigned_case_managers' => $dispAssignedCms,
                        ':follow_ups' => $dispFollowUps,
                        ':reinstated_date' => $d['reinstated_date'] ?? null,
                        ':terminated_date' => $d['terminated_date'] ?? null,
                        ':handled_by_user_id' => !empty($d['handled_by_user_id']) ? (int)$d['handled_by_user_id'] : null,
                        ':created_at' => $d['created_at'] ?? date('Y-m-d H:i:s')
                    ]);
                }
            }

            // 7. Payments
            if (!empty($data['payments']) && is_array($data['payments'])) {
                $stmt = $pdo->prepare("INSERT INTO payments (id, receipt_no, claim_id, candidate_id, payment_date, amount_paid_bhd, payment_method, reference_doc_no, cashier_notes, attachments, created_at)
                    VALUES (:id, :receipt_no, :claim_id, :candidate_id, :payment_date, :amount_paid_bhd, :payment_method, :reference_doc_no, :cashier_notes, :attachments, :created_at)
                    ON DUPLICATE KEY UPDATE
                        claim_id = VALUES(claim_id),
                        candidate_id = VALUES(candidate_id),
                        amount_paid_bhd = VALUES(amount_paid_bhd),
                        payment_method = VALUES(payment_method),
                        reference_doc_no = VALUES(reference_doc_no),
                        cashier_notes = VALUES(cashier_notes),
                        attachments = VALUES(attachments)");

                foreach ($data['payments'] as $p) {
                    $attachmentsJson = null;
                    if (!empty($p['attachments'])) {
                        $attachmentsJson = is_string($p['attachments']) ? $p['attachments'] : json_encode($p['attachments'], JSON_UNESCAPED_UNICODE);
                    }

                    $stmt->execute([
                        ':id' => (int)$p['id'],
                        ':receipt_no' => $p['receipt_no'],
                        ':claim_id' => !empty($p['claim_id']) ? (int)$p['claim_id'] : null,
                        ':candidate_id' => !empty($p['candidate_id']) ? (int)$p['candidate_id'] : null,
                        ':payment_date' => $p['payment_date'],
                        ':amount_paid_bhd' => (float)$p['amount_paid_bhd'],
                        ':payment_method' => $p['payment_method'] ?? 'Bank Transfer',
                        ':reference_doc_no' => $p['reference_doc_no'] ?? null,
                        ':cashier_notes' => $p['cashier_notes'] ?? null,
                        ':attachments' => $attachmentsJson,
                        ':created_at' => $p['created_at'] ?? date('Y-m-d H:i:s')
                    ]);
                }
            }

            // 7. Checklist Masters
            if (!empty($data['checklist_masters']) && is_array($data['checklist_masters'])) {
                self::saveChecklistMastersToMySQL($pdo, $data['checklist_masters']);
            }

            // 8. Document Categories
            if (!empty($data['document_categories']) && is_array($data['document_categories'])) {
                self::saveDocumentCategoriesToMySQL($pdo, $data['document_categories']);
            }

            // 9. Audit Logs
            if (!empty($data['audit_logs']) && is_array($data['audit_logs'])) {
                self::saveAuditLogsToMySQL($pdo, $data['audit_logs']);
            }

            // 10. Events
            if (isset($data['events']) && is_array($data['events'])) {
                self::saveEventsToMySQL($pdo, $data['events']);
            }

            // 11. Event Attendees
            if (isset($data['event_attendees']) && is_array($data['event_attendees'])) {
                self::saveEventAttendeesToMySQL($pdo, $data['event_attendees']);
            }

            // 12. Employer Jobs & Vacancies
            if (!empty($data['jobs']) && is_array($data['jobs'])) {
                self::saveJobsToMySQL($pdo, $data['jobs']);
            }

            // 13. Job Interviews
            if (isset($data['job_interviews']) && is_array($data['job_interviews'])) {
                self::saveInterviewsToMySQL($pdo, $data['job_interviews']);
            }

            // 14. Job Interview Candidates
            if (isset($data['job_interview_candidates']) && is_array($data['job_interview_candidates'])) {
                self::saveInterviewCandidatesToMySQL($pdo, $data['job_interview_candidates']);
            }

            // 15. Invoices
            if (isset($data['invoices']) && is_array($data['invoices'])) {
                self::saveInvoicesToMySQL($pdo, $data['invoices']);
            }

            if ($pdo->inTransaction()) {
                $pdo->commit();
            }
        } catch (Exception $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    private static function saveEventsToMySQL(PDO $pdo, array $events): void {
        try {
            $stmt = $pdo->prepare("INSERT INTO events (id, event_code, module_type, title, event_date, event_time, location, remarks, status, created_by, created_at)
                VALUES (:id, :event_code, :module_type, :title, :event_date, :event_time, :location, :remarks, :status, :created_by, :created_at)
                ON DUPLICATE KEY UPDATE
                    module_type = VALUES(module_type),
                    title = VALUES(title),
                    event_date = VALUES(event_date),
                    event_time = VALUES(event_time),
                    location = VALUES(location),
                    remarks = VALUES(remarks),
                    status = VALUES(status)");

            foreach ($events as $ev) {
                $stmt->execute([
                    ':id'          => (int)$ev['id'],
                    ':event_code'  => $ev['event_code'],
                    ':module_type' => in_array($ev['module_type'] ?? '', ['training', 'career_fair']) ? $ev['module_type'] : 'training',
                    ':title'       => $ev['title'],
                    ':event_date'  => $ev['event_date'],
                    ':event_time'  => $ev['event_time'] ?? null,
                    ':location'    => $ev['location'],
                    ':remarks'     => $ev['remarks'] ?? '',
                    ':status'      => $ev['status'] ?? 'upcoming',
                    ':created_by'  => !empty($ev['created_by']) ? (int)$ev['created_by'] : null,
                    ':created_at'  => $ev['created_at'] ?? date('Y-m-d H:i:s')
                ]);
            }
        } catch (Exception $e) {
            // Non-fatal
        }
    }

    private static function saveEventAttendeesToMySQL(PDO $pdo, array $attendees): void {
        try {
            self::ensureEventsTables($pdo);

            if (empty($attendees)) {
                $pdo->exec("DELETE FROM event_attendees");
                return;
            }

            $keepIds = array_values(array_filter(array_map(function ($ea) {
                return (int)($ea['id'] ?? 0);
            }, $attendees)));
            if (!empty($keepIds)) {
                $placeholders = implode(',', array_fill(0, count($keepIds), '?'));
                $delStmt = $pdo->prepare("DELETE FROM event_attendees WHERE id NOT IN ($placeholders)");
                $delStmt->execute($keepIds);
            }

            $stmt = $pdo->prepare("INSERT INTO event_attendees (id, event_id, candidate_id, status, attended_at, notes, created_at)
                VALUES (:id, :event_id, :candidate_id, :status, :attended_at, :notes, :created_at)
                ON DUPLICATE KEY UPDATE
                    status = VALUES(status),
                    attended_at = VALUES(attended_at),
                    notes = VALUES(notes)");

            foreach ($attendees as $ea) {
                $stmt->execute([
                    ':id'           => (int)$ea['id'],
                    ':event_id'     => (int)$ea['event_id'],
                    ':candidate_id' => (int)$ea['candidate_id'],
                    ':status'       => $ea['status'] ?? 'attended',
                    ':attended_at'  => $ea['attended_at'] ?? null,
                    ':notes'        => $ea['notes'] ?? '',
                    ':created_at'   => $ea['created_at'] ?? date('Y-m-d H:i:s')
                ]);
            }
        } catch (Exception $e) {
            // Non-fatal
        }
    }

    private static function saveInterviewsToMySQL(PDO $pdo, array $interviews): void {
        try {
            self::ensureInterviewTables($pdo);
            $stmt = $pdo->prepare("INSERT INTO job_interviews (id, interview_code, job_id, interview_date, interview_time, location, remarks, status, created_by, created_by_name, created_at)
                VALUES (:id, :interview_code, :job_id, :interview_date, :interview_time, :location, :remarks, :status, :created_by, :created_by_name, :created_at)
                ON DUPLICATE KEY UPDATE
                    job_id = VALUES(job_id),
                    interview_date = VALUES(interview_date),
                    interview_time = VALUES(interview_time),
                    location = VALUES(location),
                    remarks = VALUES(remarks),
                    status = VALUES(status),
                    created_by_name = VALUES(created_by_name)");

            foreach ($interviews as $int) {
                $stmt->execute([
                    ':id'              => (int)$int['id'],
                    ':interview_code'  => $int['interview_code'],
                    ':job_id'          => (int)$int['job_id'],
                    ':interview_date'  => $int['interview_date'],
                    ':interview_time'  => $int['interview_time'] ?? null,
                    ':location'        => $int['location'] ?? 'Job Center',
                    ':remarks'         => $int['remarks'] ?? '',
                    ':status'          => $int['status'] ?? 'scheduled',
                    ':created_by'      => !empty($int['created_by']) ? (int)$int['created_by'] : null,
                    ':created_by_name' => $int['created_by_name'] ?? 'Case Manager',
                    ':created_at'      => $int['created_at'] ?? date('Y-m-d H:i:s')
                ]);
            }
        } catch (Exception $e) {
            // Non-fatal
        }
    }

    private static function saveInterviewCandidatesToMySQL(PDO $pdo, array $candidates): void {
        try {
            self::ensureInterviewTables($pdo);
            $stmt = $pdo->prepare("INSERT INTO job_interview_candidates (id, interview_id, candidate_id, status, remarks, attended_at, updated_by_name, created_at)
                VALUES (:id, :interview_id, :candidate_id, :status, :remarks, :attended_at, :updated_by_name, :created_at)
                ON DUPLICATE KEY UPDATE
                    status = VALUES(status),
                    remarks = VALUES(remarks),
                    attended_at = VALUES(attended_at),
                    updated_by_name = VALUES(updated_by_name)");

            foreach ($candidates as $jic) {
                $stmt->execute([
                    ':id'              => (int)$jic['id'],
                    ':interview_id'    => (int)$jic['interview_id'],
                    ':candidate_id'    => (int)$jic['candidate_id'],
                    ':status'          => $jic['status'] ?? 'scheduled',
                    ':remarks'         => $jic['remarks'] ?? '',
                    ':attended_at'     => $jic['attended_at'] ?? null,
                    ':updated_by_name' => $jic['updated_by_name'] ?? 'Case Manager',
                    ':created_at'      => $jic['created_at'] ?? date('Y-m-d H:i:s')
                ]);
            }
        } catch (Exception $e) {
            // Non-fatal
        }
    }

    /**
     * Diagnostic status report of database subsystem
     */
    public static function getStatus(): array {
        $isMySql = self::isMySQL();
        return [
            'driver'       => $isMySql ? 'MySQL' : 'Atomic JSON Store (Fallback)',
            'is_mysql'     => $isMySql,
            'host'         => Config::getDbHost(),
            'port'         => Config::getDbPort(),
            'database'     => Config::getDbName(),
            'user'         => Config::getDbUser(),
            'environment'  => Config::getAppEnv(),
            'storage_file' => self::$storeFile
        ];
    }

    public static function initStore(): void {
        $defaultStore = [
            'settings' => [
                'app_name'           => 'Candidate Placement & Claims Management System',
                'timezone'           => 'Asia/Bahrain',
                'currency'           => 'BHD',
                'currency_symbol'    => 'BD',
                'currency_decimals'  => 3,
                'date_format'        => 'DD/MM/YYYY',
                'time_format'        => '12h',
                'country'            => 'Bahrain',
                'theme_default'      => 'light',
                'lead_days_alert_180'=> 14,
                'lead_days_alert_365'=> 21,
                'standard_tier_amount_bhd' => 500
            ],
            'users' => [
                [
                    'id'                => 1,
                    'username'          => 'superadmin',
                    'email'             => 'superadmin@sandslab.com',
                    'password_hash'     => '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', // password123
                    'full_name'         => 'Dr. Salman (Super Admin)',
                    'role'              => 'superadmin',
                    'case_manager_code' => null,
                    'phone'             => '+973 35078079',
                    'is_active'         => 1,
                    'created_at'        => '2026-01-01 10:00:00'
                ],
                [
                    'id'                => 2,
                    'username'          => 'directorate_admin',
                    'email'             => 'admin@placement.gov.bh',
                    'password_hash'     => '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
                    'full_name'         => 'Directorate Operations Admin',
                    'role'              => 'admin',
                    'case_manager_code' => null,
                    'phone'             => '+973 77931123',
                    'is_active'         => 1,
                    'created_at'        => '2026-01-02 11:00:00'
                ],
                [
                    'id'                => 3,
                    'username'          => 'cm_husain',
                    'email'             => 'husain@placement.gov.bh',
                    'password_hash'     => '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
                    'full_name'         => 'Husain Al-Mulla',
                    'role'              => 'case_manager',
                    'case_manager_code' => 'Husain',
                    'phone'             => '+973 39123451',
                    'is_active'         => 1,
                    'created_at'        => '2026-01-05 09:00:00'
                ],
                [
                    'id'                => 4,
                    'username'          => 'cm_meaad',
                    'email'             => 'meaad@placement.gov.bh',
                    'password_hash'     => '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
                    'full_name'         => 'Meaad Al-Alawi',
                    'role'              => 'case_manager',
                    'case_manager_code' => 'Meaad',
                    'phone'             => '+973 39123452',
                    'is_active'         => 1,
                    'created_at'        => '2026-01-05 09:30:00'
                ],
                [
                    'id'                => 5,
                    'username'          => 'cm_dina',
                    'email'             => 'dina@placement.gov.bh',
                    'password_hash'     => '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
                    'full_name'         => 'Dina Aldoseri',
                    'role'              => 'case_manager',
                    'case_manager_code' => 'Dina',
                    'phone'             => '+973 39123453',
                    'is_active'         => 1,
                    'created_at'        => '2026-01-06 08:30:00'
                ],
                [
                    'id'                => 6,
                    'username'          => 'cm_malak',
                    'email'             => 'malak@placement.gov.bh',
                    'password_hash'     => '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
                    'full_name'         => 'Malak Al-Sayed',
                    'role'              => 'case_manager',
                    'case_manager_code' => 'Malak',
                    'phone'             => '+973 39123454',
                    'is_active'         => 1,
                    'created_at'        => '2026-01-06 10:00:00'
                ],
                [
                    'id'                => 7,
                    'username'          => 'cm_zainab',
                    'email'             => 'zainab@placement.gov.bh',
                    'password_hash'     => '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
                    'full_name'         => 'Zainab Mattar',
                    'role'              => 'case_manager',
                    'case_manager_code' => 'Zainab Mattar',
                    'phone'             => '+973 39123455',
                    'is_active'         => 1,
                    'created_at'        => '2026-01-07 09:15:00'
                ],
                [
                    'id'                => 8,
                    'username'          => 'cm_mahdi',
                    'email'             => 'mahdi@placement.gov.bh',
                    'password_hash'     => '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
                    'full_name'         => 'Mahdi Habib',
                    'role'              => 'case_manager',
                    'case_manager_code' => 'Mahdi',
                    'phone'             => '+973 39123456',
                    'is_active'         => 1,
                    'created_at'        => '2026-01-08 11:20:00'
                ]
            ],
            'candidates' => [
                [
                    'id'                => 1,
                    'ref_no'            => 'JCP/26/268524',
                    'full_name'         => 'LULWA EZZ EBRAHIM ALBANKI',
                    'cpr_no'            => '990408710',
                    'gender'            => 'Female',
                    'education'         => 'Bachelors +',
                    'salary_bhd'        => 500.000,
                    'position_title'    => 'Quality Analyst',
                    'company_name'      => 'BAHRAIN PHARMA',
                    'employer_cr'       => 'CR-45892-1',
                    'mol_certified'     => 'Yes',
                    'joining_date'      => '2025-10-15',
                    'case_manager_id'   => 4,
                    'case_manager_name' => 'Meaad',
                    'notes'             => 'Placement confirmed under national employment program',
                    'created_at'        => '2025-10-15 08:30:00'
                ],
                [
                    'id'                => 2,
                    'ref_no'            => 'JCP/25/172042',
                    'full_name'         => 'WALEED ABDULWAHID J ABDULAZIZ',
                    'cpr_no'            => '040710890',
                    'gender'            => 'Male',
                    'education'         => 'High School',
                    'salary_bhd'        => 350.000,
                    'position_title'    => 'Sales Representative',
                    'company_name'      => 'CENTRE POINT COLOUR',
                    'employer_cr'       => 'CR-12048-2',
                    'mol_certified'     => 'Yes',
                    'joining_date'      => '2025-08-01',
                    'case_manager_id'   => 3,
                    'case_manager_name' => 'Husain',
                    'notes'             => 'Contract registered with Ministry',
                    'created_at'        => '2025-08-01 09:00:00'
                ],
                [
                    'id'                => 3,
                    'ref_no'            => 'JCP/24/057296',
                    'full_name'         => 'ASMA MOHAMMAD ASHFAQMO DIN',
                    'cpr_no'            => '010706941',
                    'gender'            => 'Female',
                    'education'         => 'Bachelors +',
                    'salary_bhd'        => 500.000,
                    'position_title'    => 'QA Specialist',
                    'company_name'      => 'Konexus IT Solutions',
                    'employer_cr'       => 'CR-90412-1',
                    'mol_certified'     => 'Yes',
                    'joining_date'      => '2025-09-10',
                    'case_manager_id'   => 4,
                    'case_manager_name' => 'Meaad',
                    'notes'             => 'Software engineering placement',
                    'created_at'        => '2025-09-10 10:15:00'
                ],
                [
                    'id'                => 4,
                    'ref_no'            => 'JCP/25/218398',
                    'full_name'         => 'ZIYAD TAREQ MAJEDA ALTHAWADI',
                    'cpr_no'            => '980309620',
                    'gender'            => 'Male',
                    'education'         => 'Bachelors +',
                    'salary_bhd'        => 508.000,
                    'position_title'    => 'Sales Executive',
                    'company_name'      => 'Bahrain Duty Free',
                    'employer_cr'       => 'CR-00215-4',
                    'mol_certified'     => 'Yes',
                    'joining_date'      => '2025-07-20',
                    'case_manager_id'   => 6,
                    'case_manager_name' => 'Malak',
                    'notes'             => 'Commercial duty free placement',
                    'created_at'        => '2025-07-20 08:45:00'
                ],
                [
                    'id'                => 5,
                    'ref_no'            => 'JCP/25/183340',
                    'full_name'         => 'AYSHA OMAR SALEH AL ALYAZEEDI',
                    'cpr_no'            => '031103103',
                    'gender'            => 'Female',
                    'education'         => 'Diploma',
                    'salary_bhd'        => 482.000,
                    'position_title'    => 'Retail Associate',
                    'company_name'      => 'Bahrain Duty Free',
                    'employer_cr'       => 'CR-00215-4',
                    'mol_certified'     => 'Yes',
                    'joining_date'      => '2025-08-15',
                    'case_manager_id'   => 7,
                    'case_manager_name' => 'Zainab Mattar',
                    'notes'             => 'Airport retail location',
                    'created_at'        => '2025-08-15 11:00:00'
                ],
                [
                    'id'                => 6,
                    'ref_no'            => 'JCP/25/210558',
                    'full_name'         => 'ALI ABDULAMEER ALI ALI MOHAMED',
                    'cpr_no'            => '990805476',
                    'gender'            => 'Male',
                    'education'         => 'High School',
                    'salary_bhd'        => 450.000,
                    'position_title'    => 'Operations Assistant',
                    'company_name'      => 'ALMOAYYED CLEANING',
                    'employer_cr'       => 'CR-33019-1',
                    'mol_certified'     => 'Yes',
                    'joining_date'      => '2025-11-01',
                    'case_manager_id'   => 4,
                    'case_manager_name' => 'Meaad',
                    'notes'             => 'Almoayyed facility maintenance',
                    'created_at'        => '2025-11-01 09:20:00'
                ],
                [
                    'id'                => 7,
                    'ref_no'            => 'JCP/25/267702',
                    'full_name'         => 'ABBAS AHMED A ALHANNAN',
                    'cpr_no'            => '000508920',
                    'gender'            => 'Male',
                    'education'         => 'High School',
                    'salary_bhd'        => 400.000,
                    'position_title'    => 'Ground Support Officer',
                    'company_name'      => 'BAHRAIN AIRPORT SERVICES',
                    'employer_cr'       => 'CR-00104-1',
                    'mol_certified'     => 'Yes',
                    'joining_date'      => '2025-11-12',
                    'case_manager_id'   => 4,
                    'case_manager_name' => 'Meaad',
                    'notes'             => 'Aviation ground handling role',
                    'created_at'        => '2025-11-12 10:00:00'
                ],
                [
                    'id'                => 8,
                    'ref_no'            => 'JCP/25/267727',
                    'full_name'         => 'MAYTHAM MOHAMED JAAFAR ALI',
                    'cpr_no'            => '970204730',
                    'gender'            => 'Male',
                    'education'         => 'High School',
                    'salary_bhd'        => 450.000,
                    'position_title'    => 'Flight Dispatch Trainee',
                    'company_name'      => 'GULF AIR ACADEMY',
                    'employer_cr'       => 'CR-78219-3',
                    'mol_certified'     => 'No',
                    'joining_date'      => '2025-12-01',
                    'case_manager_id'   => 4,
                    'case_manager_name' => 'Meaad',
                    'notes'             => 'Private aviation placement',
                    'created_at'        => '2025-12-01 08:30:00'
                ],
                [
                    'id'                => 9,
                    'ref_no'            => 'JCP/25/204298',
                    'full_name'         => 'ABDULLA MOHAMED HOORAN ALENEZI',
                    'cpr_no'            => '020309481',
                    'gender'            => 'Male',
                    'education'         => 'Bachelors +',
                    'salary_bhd'        => 550.000,
                    'position_title'    => 'Project Coordinator',
                    'company_name'      => 'ALMOAYYED CONTRACTING',
                    'employer_cr'       => 'CR-33019-2',
                    'mol_certified'     => 'Yes',
                    'joining_date'      => '2025-09-01',
                    'case_manager_id'   => 7,
                    'case_manager_name' => 'Zainab Mattar',
                    'notes'             => 'Civil engineering works',
                    'created_at'        => '2025-09-01 11:30:00'
                ],
                [
                    'id'                => 10,
                    'ref_no'            => 'JCP/26/268505',
                    'full_name'         => 'YUSUF ALI YUSUF HABIB DAGHER',
                    'cpr_no'            => '010903820',
                    'gender'            => 'Male',
                    'education'         => 'Diploma',
                    'salary_bhd'        => 450.000,
                    'position_title'    => 'Maintenance Technician',
                    'company_name'      => 'KHALID SERVICES',
                    'employer_cr'       => 'CR-54128-1',
                    'mol_certified'     => 'No',
                    'joining_date'      => '2026-01-10',
                    'case_manager_id'   => 8,
                    'case_manager_name' => 'Mahdi',
                    'notes'             => 'Electro-mechanical maintenance',
                    'created_at'        => '2026-01-10 14:00:00'
                ],
                [
                    'id'                => 11,
                    'ref_no'            => 'JCP/25/219615',
                    'full_name'         => 'HUSAIN ABDULMONEM HU MOTHANNA',
                    'cpr_no'            => '010207910',
                    'gender'            => 'Male',
                    'education'         => 'High School',
                    'salary_bhd'        => 450.000,
                    'position_title'    => 'Facility Inspector',
                    'company_name'      => 'ALMOAYYED CLEANING',
                    'employer_cr'       => 'CR-33019-1',
                    'mol_certified'     => 'Yes',
                    'joining_date'      => '2025-10-01',
                    'case_manager_id'   => 3,
                    'case_manager_name' => 'Husain',
                    'notes'             => 'Site inspection team',
                    'created_at'        => '2025-10-01 10:10:00'
                ],
                [
                    'id'                => 12,
                    'ref_no'            => 'JCP/25/212208',
                    'full_name'         => 'WALAA ISA A. HASAN',
                    'cpr_no'            => '990900045',
                    'gender'            => 'Female',
                    'education'         => 'Bachelors +',
                    'salary_bhd'        => 700.000,
                    'position_title'    => 'Senior Recruiter',
                    'company_name'      => 'STUDENT PLATFORM',
                    'employer_cr'       => 'CR-62910-1',
                    'mol_certified'     => 'Yes',
                    'joining_date'      => '2025-07-01',
                    'case_manager_id'   => 3,
                    'case_manager_name' => 'Husain',
                    'notes'             => 'HR and talent placement specialist',
                    'created_at'        => '2025-07-01 09:00:00'
                ],
                [
                    'id'                => 13,
                    'ref_no'            => 'JCP/25/215389',
                    'full_name'         => 'DINA MOHAMED YUSUF ALDOSERI',
                    'cpr_no'            => '010408520',
                    'gender'            => 'Female',
                    'education'         => 'Bachelors +',
                    'salary_bhd'        => 620.000,
                    'position_title'    => 'Clinical Administrator',
                    'company_name'      => 'KOREAN MEDICAL CENTER',
                    'employer_cr'       => 'CR-88201-1',
                    'mol_certified'     => 'Yes',
                    'joining_date'      => '2025-06-15',
                    'case_manager_id'   => 5,
                    'case_manager_name' => 'Dina',
                    'notes'             => 'Healthcare operations coordinator',
                    'created_at'        => '2025-06-15 08:00:00'
                ]
            ],
            'milestones' => [
                ['id' => 1, 'candidate_id' => 1, 'milestone_type' => 'placement', 'milestone_title' => 'Placement Claim (Day 0)', 'due_date' => '2025-10-15', 'status' => 'claimed', 'alert_dispatched' => 1],
                ['id' => 2, 'candidate_id' => 1, 'milestone_type' => '180_days', 'milestone_title' => '6-Month Claim (+180d)', 'due_date' => '2026-04-13', 'status' => 'due', 'alert_dispatched' => 1],
                ['id' => 3, 'candidate_id' => 1, 'milestone_type' => '365_days', 'milestone_title' => '12-Month Claim (+365d)', 'due_date' => '2026-10-15', 'status' => 'upcoming', 'alert_dispatched' => 0],
                ['id' => 4, 'candidate_id' => 2, 'milestone_type' => 'placement', 'milestone_title' => 'Placement Claim (Day 0)', 'due_date' => '2025-08-01', 'status' => 'claimed', 'alert_dispatched' => 1],
                ['id' => 5, 'candidate_id' => 2, 'milestone_type' => '180_days', 'milestone_title' => '6-Month Claim (+180d)', 'due_date' => '2026-01-28', 'status' => 'claimed', 'alert_dispatched' => 1],
                ['id' => 6, 'candidate_id' => 2, 'milestone_type' => '365_days', 'milestone_title' => '12-Month Claim (+365d)', 'due_date' => '2026-08-01', 'status' => 'upcoming', 'alert_dispatched' => 0],
                ['id' => 7, 'candidate_id' => 3, 'milestone_type' => 'placement', 'milestone_title' => 'Placement Claim (Day 0)', 'due_date' => '2025-09-10', 'status' => 'claimed', 'alert_dispatched' => 1],
                ['id' => 8, 'candidate_id' => 3, 'milestone_type' => '180_days', 'milestone_title' => '6-Month Claim (+180d)', 'due_date' => '2026-03-09', 'status' => 'disputed', 'alert_dispatched' => 1],
                ['id' => 9, 'candidate_id' => 4, 'milestone_type' => 'placement', 'milestone_title' => 'Placement Claim (Day 0)', 'due_date' => '2025-07-20', 'status' => 'claimed', 'alert_dispatched' => 1],
                ['id' => 10, 'candidate_id' => 4, 'milestone_type' => '180_days', 'milestone_title' => '6-Month Claim (+180d)', 'due_date' => '2026-01-16', 'status' => 'claimed', 'alert_dispatched' => 1],
                ['id' => 11, 'candidate_id' => 12, 'milestone_type' => 'placement', 'milestone_title' => 'Placement Claim (Day 0)', 'due_date' => '2025-07-01', 'status' => 'claimed', 'alert_dispatched' => 1],
                ['id' => 12, 'candidate_id' => 12, 'milestone_type' => '180_days', 'milestone_title' => '6-Month Claim (+180d)', 'due_date' => '2025-12-28', 'status' => 'claimed', 'alert_dispatched' => 1],
                ['id' => 13, 'candidate_id' => 12, 'milestone_type' => '365_days', 'milestone_title' => '12-Month Claim (+365d)', 'due_date' => '2026-07-01', 'status' => 'due', 'alert_dispatched' => 1],
                ['id' => 14, 'candidate_id' => 13, 'milestone_type' => 'placement', 'milestone_title' => 'Placement Claim (Day 0)', 'due_date' => '2025-06-15', 'status' => 'claimed', 'alert_dispatched' => 1],
                ['id' => 15, 'candidate_id' => 13, 'milestone_type' => '180_days', 'milestone_title' => '6-Month Claim (+180d)', 'due_date' => '2025-12-12', 'status' => 'claimed', 'alert_dispatched' => 1],
                ['id' => 16, 'candidate_id' => 13, 'milestone_type' => '365_days', 'milestone_title' => '12-Month Claim (+365d)', 'due_date' => '2026-06-15', 'status' => 'overdue', 'alert_dispatched' => 1]
            ],
            'claims' => [
                [
                    'id'                => 1,
                    'claim_ref'         => 'CLM-2025-001',
                    'candidate_id'      => 1,
                    'milestone_id'      => 1,
                    'claim_type'        => 'placement',
                    'claim_amount_bhd'  => 797.500, // Manually entered
                    'status'            => 'settled',
                    'claim_date'        => '2025-10-20',
                    'case_manager_id'   => 4,
                    'case_manager_name' => 'Meaad',
                    'remarks'           => 'Approved standard placement claim for Bahrain Pharma',
                    'created_at'        => '2025-10-20 11:00:00'
                ],
                [
                    'id'                => 2,
                    'claim_ref'         => 'CLM-2025-002',
                    'candidate_id'      => 2,
                    'milestone_id'      => 4,
                    'claim_type'        => 'placement',
                    'claim_amount_bhd'  => 605.000,
                    'status'            => 'settled',
                    'claim_date'        => '2025-08-05',
                    'case_manager_id'   => 3,
                    'case_manager_name' => 'Husain',
                    'remarks'           => 'Initial placement agreed contract amount',
                    'created_at'        => '2025-08-05 09:30:00'
                ],
                [
                    'id'                => 3,
                    'claim_ref'         => 'CLM-2026-003',
                    'candidate_id'      => 2,
                    'milestone_id'      => 5,
                    'claim_type'        => '180_days',
                    'claim_amount_bhd'  => 605.000,
                    'status'            => 'undisputed',
                    'claim_date'        => '2026-02-02',
                    'case_manager_id'   => 3,
                    'case_manager_name' => 'Husain',
                    'remarks'           => '6-Month employment attendance verified',
                    'created_at'        => '2026-02-02 14:00:00'
                ],
                [
                    'id'                => 4,
                    'claim_ref'         => 'CLM-2025-004',
                    'candidate_id'      => 3,
                    'milestone_id'      => 7,
                    'claim_type'        => 'placement',
                    'claim_amount_bhd'  => 797.500,
                    'status'            => 'settled',
                    'claim_date'        => '2025-09-15',
                    'case_manager_id'   => 4,
                    'case_manager_name' => 'Meaad',
                    'remarks'           => 'Placement confirmed with Konexus',
                    'created_at'        => '2025-09-15 10:45:00'
                ],
                [
                    'id'                => 5,
                    'claim_ref'         => 'CLM-2026-005',
                    'candidate_id'      => 3,
                    'milestone_id'      => 8,
                    'claim_type'        => '180_days',
                    'claim_amount_bhd'  => 797.500,
                    'status'            => 'disputed',
                    'claim_date'        => '2026-03-12',
                    'case_manager_id'   => 4,
                    'case_manager_name' => 'Meaad',
                    'remarks'           => 'Employer noted resignation before 180 days',
                    'created_at'        => '2026-03-12 11:30:00'
                ],
                [
                    'id'                => 6,
                    'claim_ref'         => 'CLM-2025-006',
                    'candidate_id'      => 4,
                    'milestone_id'      => 9,
                    'claim_type'        => 'placement',
                    'claim_amount_bhd'  => 660.000,
                    'status'            => 'settled',
                    'claim_date'        => '2025-07-25',
                    'case_manager_id'   => 6,
                    'case_manager_name' => 'Malak',
                    'remarks'           => 'Placement agreed for Duty Free',
                    'created_at'        => '2025-07-25 15:00:00'
                ],
                [
                    'id'                => 7,
                    'claim_ref'         => 'CLM-2026-007',
                    'candidate_id'      => 4,
                    'milestone_id'      => 10,
                    'claim_type'        => '180_days',
                    'claim_amount_bhd'  => 660.000,
                    'status'            => 'undisputed',
                    'claim_date'        => '2026-01-20',
                    'case_manager_id'   => 6,
                    'case_manager_name' => 'Malak',
                    'remarks'           => 'Approved 6-month claim for Duty Free',
                    'created_at'        => '2026-01-20 12:00:00'
                ],
                [
                    'id'                => 8,
                    'claim_ref'         => 'CLM-2025-008',
                    'candidate_id'      => 12,
                    'milestone_id'      => 11,
                    'claim_type'        => 'placement',
                    'claim_amount_bhd'  => 880.000,
                    'status'            => 'settled',
                    'claim_date'        => '2025-07-05',
                    'case_manager_id'   => 3,
                    'case_manager_name' => 'Husain',
                    'remarks'           => 'Placement confirmed Student Platform',
                    'created_at'        => '2025-07-05 09:30:00'
                ],
                [
                    'id'                => 9,
                    'claim_ref'         => 'CLM-2026-009',
                    'candidate_id'      => 12,
                    'milestone_id'      => 12,
                    'claim_type'        => '180_days',
                    'claim_amount_bhd'  => 880.000,
                    'status'            => 'settled',
                    'claim_date'        => '2026-01-05',
                    'case_manager_id'   => 3,
                    'case_manager_name' => 'Husain',
                    'remarks'           => '6M employment milestone completed',
                    'created_at'        => '2026-01-05 16:00:00'
                ],
                [
                    'id'                => 10,
                    'claim_ref'         => 'CLM-2025-010',
                    'candidate_id'      => 13,
                    'milestone_id'      => 14,
                    'claim_type'        => 'placement',
                    'claim_amount_bhd'  => 880.000,
                    'status'            => 'settled',
                    'claim_date'        => '2025-06-20',
                    'case_manager_id'   => 5,
                    'case_manager_name' => 'Dina',
                    'remarks'           => 'Clinical placement approved',
                    'created_at'        => '2025-06-20 10:15:00'
                ],
                [
                    'id'                => 11,
                    'claim_ref'         => 'CLM-2026-011',
                    'candidate_id'      => 13,
                    'milestone_id'      => 15,
                    'claim_type'        => '180_days',
                    'claim_amount_bhd'  => 880.000,
                    'status'            => 'undisputed',
                    'claim_date'        => '2025-12-18',
                    'case_manager_id'   => 5,
                    'case_manager_name' => 'Dina',
                    'remarks'           => 'Awaiting balance collection',
                    'created_at'        => '2025-12-18 14:30:00'
                ]
            ],
            'disputes' => [
                [
                    'id'                 => 1,
                    'claim_id'           => 5,
                    'dispute_category'   => 'Employer Disagreement',
                    'dispute_reason'     => 'Employer asserts candidate tendered resignation before completing 180 days.',
                    'dispute_date'       => '2026-03-15',
                    'status'             => 'active_dispute',
                    'resolution_notes'   => 'Case manager reviewing GOSI exit records with Ministry',
                    'handled_by_user_id' => 4,
                    'created_at'         => '2026-03-15 11:00:00'
                ]
            ],
            'payments' => [
                ['id' => 1, 'receipt_no' => 'RCPT-2025-0142', 'claim_id' => 1, 'payment_date' => '2025-11-10', 'amount_paid_bhd' => 797.500, 'payment_method' => 'Bank Transfer', 'reference_doc_no' => 'BBK-TRF-994102', 'cashier_notes' => 'Full payment settled via BBK wire'],
                ['id' => 2, 'receipt_no' => 'RCPT-2025-0108', 'claim_id' => 2, 'payment_date' => '2025-08-25', 'amount_paid_bhd' => 605.000, 'payment_method' => 'Cheque', 'reference_doc_no' => 'NBB-CHQ-44810', 'cashier_notes' => 'Cheque cleared NBB'],
                ['id' => 3, 'receipt_no' => 'RCPT-2026-0033', 'claim_id' => 3, 'payment_date' => '2026-02-15', 'amount_paid_bhd' => 300.000, 'payment_method' => 'Bank Transfer', 'reference_doc_no' => 'AUB-TRF-11029', 'cashier_notes' => 'First installment partial payment received'],
                ['id' => 4, 'receipt_no' => 'RCPT-2025-0129', 'claim_id' => 4, 'payment_date' => '2025-10-02', 'amount_paid_bhd' => 797.500, 'payment_method' => 'Bank Transfer', 'reference_doc_no' => 'BISB-TRF-88102', 'cashier_notes' => 'Settled in full'],
                ['id' => 5, 'receipt_no' => 'RCPT-2025-0091', 'claim_id' => 6, 'payment_date' => '2025-08-12', 'amount_paid_bhd' => 660.000, 'payment_method' => 'Cheque', 'reference_doc_no' => 'BIB-CHQ-00219', 'cashier_notes' => 'Settled in full'],
                ['id' => 6, 'receipt_no' => 'RCPT-2026-0045', 'claim_id' => 7, 'payment_date' => '2026-02-01', 'amount_paid_bhd' => 400.000, 'payment_method' => 'Bank Transfer', 'reference_doc_no' => 'NBB-TRF-66104', 'cashier_notes' => 'Partial receipt for Duty Free claim'],
                ['id' => 7, 'receipt_no' => 'RCPT-2025-0082', 'claim_id' => 8, 'payment_date' => '2025-07-20', 'amount_paid_bhd' => 880.000, 'payment_method' => 'Bank Transfer', 'reference_doc_no' => 'BBK-TRF-55102', 'cashier_notes' => 'Full settlement'],
                ['id' => 8, 'receipt_no' => 'RCPT-2026-0012', 'claim_id' => 9, 'payment_date' => '2026-01-18', 'amount_paid_bhd' => 880.000, 'payment_method' => 'Bank Transfer', 'reference_doc_no' => 'BBK-TRF-77291', 'cashier_notes' => 'Full settlement 6M'],
                ['id' => 9, 'receipt_no' => 'RCPT-2025-0065', 'claim_id' => 10, 'payment_date' => '2025-07-02', 'amount_paid_bhd' => 880.000, 'payment_method' => 'Cheque', 'reference_doc_no' => 'AUB-CHQ-10492', 'cashier_notes' => 'Cleared'],
                ['id' => 10, 'receipt_no' => 'RCPT-2026-0005', 'claim_id' => 11, 'payment_date' => '2026-01-10', 'amount_paid_bhd' => 500.000, 'payment_method' => 'Bank Transfer', 'reference_doc_no' => 'NBB-TRF-33019', 'cashier_notes' => 'Partial collection 500 BHD, balance 380 BHD remaining']
            ],
            'audit_logs' => [
                ['id' => 1, 'user_id' => 1, 'username' => 'superadmin', 'role' => 'superadmin', 'action' => 'SYSTEM_INIT', 'entity_type' => 'system', 'entity_id' => null, 'details' => 'Application initialized with default Bahrain settings', 'created_at' => '2026-01-01 10:00:00'],
                ['id' => 2, 'user_id' => 3, 'username' => 'cm_husain', 'role' => 'case_manager', 'action' => 'CLAIM_CREATED', 'entity_type' => 'claim', 'entity_id' => 3, 'details' => 'Entered manual claim amount 605.000 BHD for Waleed Abdulwahid', 'created_at' => '2026-02-02 14:00:00'],
                ['id' => 3, 'user_id' => 4, 'username' => 'cm_meaad', 'role' => 'case_manager', 'action' => 'DISPUTE_LOGGED', 'entity_type' => 'dispute', 'entity_id' => 1, 'details' => 'Logged dispute for claim CLM-2026-005', 'created_at' => '2026-03-15 11:00:00']
            ],
            'events' => self::getDefaultEvents(),
            'event_attendees' => []
        ];

        self::saveStore($defaultStore);
    }
}
