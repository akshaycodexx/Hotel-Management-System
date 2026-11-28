<?php
/**
 * ═══════════════════════════════════════════════════════════════════════════
 * Secret Encryption Helper — CLI Only
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * Encrypts a plain string using AES-256-GCM with your APP_ENCRYPTION_KEY.
 * Use this to generate the BUSY_INTEGRATION_PASS value for your .env file.
 * 
 * USAGE:
 *   php scripts/encrypt_secret.php "HELLOWORLD"
 * 
 * OUTPUT:
 *   ENC1:xN3kL9pQ:mR7vB2wC:fA8dK4jH...
 * 
 * Then paste this into .env as:
 *   BUSY_INTEGRATION_PASS=ENC1:xN3kL9pQ:mR7vB2wC:fA8dK4jH...
 * 
 * ⚠️ Delete or restrict access to this file after initial setup.
 * ═══════════════════════════════════════════════════════════════════════════
 */

// Delete this after use it.

// Prevent web access
if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit("This script can only be run from the command line.\n");
}

// Bootstrap the app (adjust path if needed)
require_once __DIR__ . '/../vendor/autoload.php';

// Load .env
if (file_exists(__DIR__ . '/../.env')) {
    $dotenv = Dotenv\Dotenv::createImmutable(__DIR__ . '/..');
    $dotenv->load();
}

// Load helpers
require_once __DIR__ . '/../src/Helpers/constants.php';
require_once __DIR__ . '/../src/Helpers/functions.php';

use App\Core\Crypto;

// ═══ Parse arguments ═══
if ($argc < 2) {
    echo "\n";
    echo "╔══════════════════════════════════════════════════════════════╗\n";
    echo "║  SECRET ENCRYPTION HELPER                                    ║\n";
    echo "╚══════════════════════════════════════════════════════════════╝\n";
    echo "\n";
    echo "USAGE:\n";
    echo "  php scripts/encrypt_secret.php \"YOUR_PLAIN_PASSWORD\"\n";
    echo "\n";
    echo "EXAMPLE:\n";
    echo "  php scripts/encrypt_secret.php \"HELLOWORLD\"\n";
    echo "\n";
    echo "OUTPUT: An encrypted token like ENC1:xN3kL9pQ:mR7vB2wC:...\n";
    echo "  Paste this into .env as:\n";
    echo "    BUSY_INTEGRATION_PASS=<the-encrypted-token>\n";
    echo "\n";
    exit(1);
}

$plain = $argv[1];

if (strlen($plain) < 1) {
    echo "❌ Error: Password cannot be empty.\n";
    exit(1);
}

// ═══ Verify encryption key exists ═══
try {
    // Force key validation by attempting a tiny encryption
    $test = Crypto::encrypt('test');
    Crypto::decrypt($test);
} catch (\Throwable $e) {
    echo "\n❌ Error: " . $e->getMessage() . "\n\n";
    echo "TO FIX:\n";
    echo "  1. Generate a new AES key:\n";
    echo "     php -r \"echo bin2hex(random_bytes(32)) . PHP_EOL;\"\n\n";
    echo "  2. Add it to .env:\n";
    echo "     APP_ENCRYPTION_KEY=<the-64-hex-string>\n\n";
    echo "  3. Run this script again.\n\n";
    exit(1);
}

// ═══ Encrypt ═══
try {
    $encrypted = Crypto::encrypt($plain);
} catch (\Throwable $e) {
    echo "\n❌ Encryption failed: " . $e->getMessage() . "\n";
    exit(1);
}

// ═══ Verify round-trip ═══
try {
    $decrypted = Crypto::decrypt($encrypted);
    if ($decrypted !== $plain) {
        throw new \RuntimeException('Round-trip verification failed.');
    }
} catch (\Throwable $e) {
    echo "\n❌ Verification failed: " . $e->getMessage() . "\n";
    exit(1);
}

// ═══ Success — print result ═══
echo "\n";
echo "╔══════════════════════════════════════════════════════════════╗\n";
echo "║  ✅ ENCRYPTION SUCCESSFUL                                    ║\n";
echo "╚══════════════════════════════════════════════════════════════╝\n";
echo "\n";
echo "📋 ADD THIS TO YOUR .env FILE:\n";
echo "─────────────────────────────────────────────────────────────\n";
echo "BUSY_INTEGRATION_PASS={$encrypted}\n";
echo "─────────────────────────────────────────────────────────────\n";
echo "\n";
echo "🔒 SECURITY REMINDERS:\n";
echo "  • Ensure .env has 600 permissions (chmod 600 .env)\n";
echo "  • Ensure .env is in .gitignore\n";
echo "  • Never commit or share this token\n";
echo "  • Never share the APP_ENCRYPTION_KEY\n";
echo "  • Consider deleting this script after use\n";
echo "\n";