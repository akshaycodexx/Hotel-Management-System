<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Request;
use App\Core\Response;
use App\Core\Logger;

/**
 * Hardened server-side folder browser (SuperAdminOnly).
 * Enforces canonical realpath() checks, blocks path traversal / UNC paths / system & secret dirs.
 */
class FileSystemController
{
    /** Default drive roots if FILESYSTEM_ALLOWED_ROOTS env is not configured */
    private const DEFAULT_ALLOWED_ROOTS = ['C:\\', 'D:\\', 'E:\\', 'F:\\'];

    /** Sensitive directory segments always blocked from browsing */
    private const BLOCKED_SEGMENTS = [
        'windows',
        'programdata',
        'system volume information',
        '$recycle.bin',
        'recovery',
        'perflogs',
        '.git',
        '.ssh',
    ];

    /**
     * GET /api/superadmin/fs/browse?path=C:\BusyWin\DATA
     */
    public function browse(): void
    {
        try {
            $rawPath = (string) (Request::query('path') ?? '');

            // Block null bytes, traversal segments, and UNC network paths (\\server\share)
            if (
                str_contains($rawPath, "\0") ||
                preg_match('/(^|[\\\\\/])\.\.([\\\\\/]|$)/', $rawPath) ||
                str_starts_with(trim($rawPath), '\\\\') ||
                str_starts_with(trim($rawPath), '//')
            ) {
                Response::error('Invalid or forbidden path.', HTTP_UNPROCESSABLE);
                return;
            }

            $path = $this->normalize($rawPath);

            // Default to listing allowed roots
            if ($path === '') {
                Response::success([
                    'path'    => '',
                    'parent'  => null,
                    'is_root' => true,
                    'folders' => $this->listDrives(),
                    'files'   => [],
                ]);
                return;
            }

            // Canonicalize via realpath() BEFORE allowlist/blocklist verification
            $resolved = @realpath($path);
            if ($resolved === false || !is_dir($resolved)) {
                Response::error('Directory not found.', HTTP_NOT_FOUND ?? 404);
                return;
            }
            $resolved = $this->normalize($resolved);

            if (!$this->isAllowed($resolved) || $this->isBlockedPath($resolved)) {
                Logger::warning('Blocked filesystem browse attempt', ['path' => $resolved]);
                Response::error('Access to this directory is not permitted.', HTTP_FORBIDDEN);
                return;
            }

            $folders = [];
            $files   = [];

            $iter = @scandir($resolved);
            if ($iter === false) {
                Response::error('Cannot read directory.', HTTP_INTERNAL_ERROR);
                return;
            }

            foreach ($iter as $entry) {
                if ($entry === '.' || $entry === '..') continue;
                // Hide sensitive dotfiles (.env, .git, etc.)
                if (str_starts_with($entry, '.')) continue;

                $full = rtrim($resolved, '\\/') . DIRECTORY_SEPARATOR . $entry;

                if (@is_dir($full)) {
                    if ($this->isBlockedSegment($entry)) continue;
                    $folders[] = [
                        'name' => $entry,
                        'path' => $full,
                    ];
                } elseif (@is_file($full)) {
                    $files[] = [
                        'name' => $entry,
                        'path' => $full,
                        'size' => @filesize($full) ?: 0,
                    ];
                }
            }

            usort($folders, fn($a, $b) => strcasecmp($a['name'], $b['name']));
            usort($files,   fn($a, $b) => strcasecmp($a['name'], $b['name']));

            Response::success([
                'path'    => $resolved,
                'parent'  => $this->getParent($resolved),
                'is_root' => false,
                'folders' => $folders,
                'files'   => $files,
            ]);
        } catch (\Throwable $e) {
            Logger::error('FS browse failed: ' . $e->getMessage());
            $msg = (($_ENV['APP_DEBUG'] ?? 'false') === 'true')
                ? 'Browse failed: ' . $e->getMessage()
                : 'Unable to browse directory.';
            Response::error($msg, HTTP_INTERNAL_ERROR);
        }
    }

    // ─── Helpers ─────────────────────────────────────────

    private function getAllowedRoots(): array
    {
        $envRoots = trim((string) ($_ENV['FILESYSTEM_ALLOWED_ROOTS'] ?? ''));
        if ($envRoots !== '') {
            $parsed = array_filter(array_map(fn($r) => $this->normalize($r), explode(',', $envRoots)));
            if (!empty($parsed)) {
                return array_values($parsed);
            }
        }
        return self::DEFAULT_ALLOWED_ROOTS;
    }

    private function normalize(string $path): string
    {
        $path = trim($path);
        if ($path === '') return '';
        $path = str_replace('/', '\\', $path);
        if (strlen($path) > 3) {
            $path = rtrim($path, '\\');
        }
        return $path;
    }

    private function isAllowed(string $path): bool
    {
        $upper = strtoupper($path);
        foreach ($this->getAllowedRoots() as $root) {
            $rootUpper = strtoupper($root);
            if ($upper === $rootUpper || str_starts_with($upper, rtrim($rootUpper, '\\') . '\\')) {
                return true;
            }
        }
        return false;
    }

    private function isBlockedSegment(string $segment): bool
    {
        return in_array(strtolower(trim($segment)), self::BLOCKED_SEGMENTS, true);
    }

    private function isBlockedPath(string $path): bool
    {
        $parts = explode('\\', $path);
        foreach ($parts as $part) {
            if ($part !== '' && $this->isBlockedSegment($part)) {
                return true;
            }
        }
        return false;
    }

    private function getParent(string $path): ?string
    {
        if (preg_match('/^[A-Za-z]:\\\\?$/', $path)) return '';
        $parent = dirname($path);
        if (preg_match('/^[A-Za-z]:$/', $parent)) $parent .= '\\';
        $parent = $this->normalize($parent);
        return $this->isAllowed($parent) ? $parent : '';
    }

    private function listDrives(): array
    {
        $drives = [];
        foreach ($this->getAllowedRoots() as $root) {
            if (@is_dir($root)) {
                $drives[] = [
                    'name' => rtrim($root, '\\'),
                    'path' => $root,
                ];
            }
        }
        return $drives;
    }
}
