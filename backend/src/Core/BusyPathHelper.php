<?php

declare(strict_types=1);

namespace App\Core;

use RuntimeException;

/**
 * Resolves Busy Access DB file paths from the configured company folder.
 *
 * Busy stores different data in different .bds files within the company folder:
 *   - db.bds                    → Users, company config, general settings
 *   - db1<YEAR>.bds             → Stock items, transactions, financial data
 *     (e.g., db12026.bds for fiscal year 2026)
 *
 * Usage:
 *   $companyPath = '/path/to/COMP0001';
 *   BusyPathHelper::admin($companyPath)  → '/path/to/COMP0001/db.bds'
 *   BusyPathHelper::data($companyPath)   → '/path/to/COMP0001/db12026.bds'
 */
class BusyPathHelper
{
    /**
     * Returns the ADMIN database path (users, config).
     * File: db.bds
     */
    public static function admin(string $companyFolder): string
    {
        $folder = self::normalizeFolder($companyFolder);
        $file   = $folder . DIRECTORY_SEPARATOR . 'db.bds';

        if (!file_exists($file)) {
            throw new RuntimeException(
                "Busy admin database (db.bds) not found in folder: {$folder}. "
                . "Verify the folder path is correct.",
                HTTP_INTERNAL_ERROR
            );
        }

        return $file;
    }

    /**
     * Returns the DATA database path (stock, transactions).
     * File: db1<YEAR>.bds where <YEAR> is the current fiscal year.
     *
     * Business logic:
     *   - Indian fiscal year runs April → March
     *   - So April 2026 → March 2027 = FY 2026 = "db12026.bds"
     *   - Current month Jan-Mar 2027 = still FY 2026 = "db12026.bds"
     *   - April 2027 onwards = FY 2027 = "db12027.bds"
     */
    public static function data(string $companyFolder, ?int $fiscalYear = null): string
    {
        $folder = self::normalizeFolder($companyFolder);
        $year   = $fiscalYear ?? self::currentFiscalYear();
        $file   = $folder . DIRECTORY_SEPARATOR . "db1{$year}.bds";

        if (!file_exists($file)) {
            // Try to find any db1*.bds and give a helpful error listing what's there
            $available = self::listAvailableDataFiles($folder);
            $hint = empty($available)
                ? "No data files (db1*.bds) found in {$folder}."
                : "Available data files: " . implode(', ', $available);

            throw new RuntimeException(
                "Busy data database ({db1{$year}.bds}) not found in folder: {$folder}. {$hint}",
                HTTP_INTERNAL_ERROR
            );
        }

        return $file;
    }

    /**
     * Auto-detect the LATEST available data file if the current year isn't found.
     * Useful for reporting old data.
     */
    public static function dataAutoDetect(string $companyFolder): string
    {
        $folder = self::normalizeFolder($companyFolder);
        $files = self::listAvailableDataFiles($folder);

        if (empty($files)) {
            throw new RuntimeException(
                "No Busy data files (db1*.bds) found in folder: {$folder}.",
                HTTP_INTERNAL_ERROR
            );
        }

        // Sort descending — latest year first
        rsort($files);
        return $folder . DIRECTORY_SEPARATOR . $files[0];
    }

    /**
     * Get the current fiscal year (Indian FY: April to March).
     */
    public static function currentFiscalYear(): int
    {
        $month = (int) date('n');
        $year  = (int) date('Y');
        // Jan-Mar → previous calendar year is the FY
        return $month < 4 ? $year - 1 : $year;
    }

    /**
     * Normalize the folder path — strip trailing slashes, verify it exists.
     */
    private static function normalizeFolder(string $companyFolder): string
    {
        $folder = trim($companyFolder);
        $folder = rtrim($folder, "\\/");

        if ($folder === '') {
            throw new RuntimeException(
                'Busy company folder is not configured.',
                HTTP_UNPROCESSABLE
            );
        }

        // If user accidentally provided a file path, strip the filename
        if (preg_match('/\.(bds|mdb|accdb)$/i', $folder)) {
            $folder = dirname($folder);
        }

        if (!is_dir($folder)) {
            throw new RuntimeException(
                "Busy company folder does not exist or is not accessible: {$folder}",
                HTTP_INTERNAL_ERROR
            );
        }

        return $folder;
    }

    /**
     * List all db1*.bds files in a folder (returns just filenames, sorted).
     */
    private static function listAvailableDataFiles(string $folder): array
    {
        $files = [];
        try {
            foreach (scandir($folder) ?: [] as $entry) {
                if (preg_match('/^db1(\d{4})\.bds$/i', $entry)) {
                    $files[] = $entry;
                }
            }
            sort($files);
        } catch (\Throwable $e) {
            // Ignore — return empty array
        }
        return $files;
    }
}