<?php

require __DIR__ . '/vendor/autoload.php';

// force-sync.php (delete after use)
// Adjust to your bootstrap file path
require __DIR__ . '/config/bootstrap.php';
// Or if you have a different init file:
// require __DIR__ . '/public/index.php'; // may cause issues, use bootstrap only

use App\Services\BusyUserSyncService;

echo "Starting Busy user sync...\n";

try {
    $service = new BusyUserSyncService();
    $stats = $service->syncUsers();

    echo "Sync complete!\n";
    echo "  - Total in Busy:  {$stats['total_in_busy']}\n";
    echo "  - Created admins: {$stats['created_admins']}\n";
    echo "  - Created pending: {$stats['created_pending']}\n";
    echo "  - Updated:        {$stats['updated']}\n";
    echo "  - Skipped:        {$stats['skipped']}\n";

    if (!empty($stats['errors'])) {
        echo "\nErrors:\n";
        foreach ($stats['errors'] as $err) {
            echo "  - {$err['user']}: {$err['error']}\n";
        }
    }

    echo "\nDefault passwords:\n";
    echo "  - Admins:  admin123\n";
    echo "  - Others:  staff123\n";
} catch (\Throwable $e) {
    echo "SYNC FAILED: " . $e->getMessage() . "\n";
    exit(1);
}