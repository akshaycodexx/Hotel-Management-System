<?php
declare(strict_types=1);

namespace App\Core;

use RuntimeException;

/**
 * AES-256-GCM authenticated encryption for secrets at rest.
 *
 * Ciphertext format: "ENC1:<base64(iv)>:<base64(tag)>:<base64(ciphertext)>"
 *   - ENC1 = version marker (allows future algorithm changes)
 *   - IV   = 12 random bytes (per encryption, never reused)
 *   - TAG  = 16 bytes GCM authentication tag (detects tampering)
 *
 * The 32-byte encryption key is loaded from APP_ENCRYPTION_KEY in .env.
 * 
 * ⚠️ SECURITY RULES:
 *   - Never log or echo the plain (decrypted) value.
 *   - Never send plain value in any API response.
 *   - Never commit .env to version control.
 *   - Rotating the key invalidates all encrypted data — decrypt+re-encrypt first.
 */
final class Crypto
{
    private const CIPHER  = 'aes-256-gcm';
    private const VERSION = 'ENC1';
    private const IV_LEN  = 12;   // 96 bits — standard for GCM
    private const TAG_LEN = 16;   // 128 bits — standard GCM tag

    /**
     * Encrypt a plain string. Returns a self-contained token safe to store anywhere.
     */
    public static function encrypt(string $plain): string
    {
        if ($plain === '') return '';

        $key = self::key();
        $iv  = random_bytes(self::IV_LEN);
        $tag = '';

        $cipher = openssl_encrypt(
            $plain,
            self::CIPHER,
            $key,
            OPENSSL_RAW_DATA,
            $iv,
            $tag,
            '',                 // no additional authenticated data
            self::TAG_LEN
        );

        if ($cipher === false) {
            throw new RuntimeException('Encryption failed.');
        }

        return implode(':', [
            self::VERSION,
            base64_encode($iv),
            base64_encode($tag),
            base64_encode($cipher),
        ]);
    }

    /**
     * Decrypt a token produced by encrypt(). Throws on tamper/corruption/wrong-key.
     */
    public static function decrypt(string $token): string
    {
        if ($token === '') return '';

        // If it doesn't start with our version marker, assume it's already plain
        // (allows a graceful migration if plain values exist during transition)
        if (!str_starts_with($token, self::VERSION . ':')) {
            return $token;
        }

        $parts = explode(':', $token, 4);
        if (count($parts) !== 4) {
            throw new RuntimeException('Invalid ciphertext format.');
        }

        [, $ivB64, $tagB64, $cipherB64] = $parts;

        $iv     = base64_decode($ivB64, true);
        $tag    = base64_decode($tagB64, true);
        $cipher = base64_decode($cipherB64, true);

        if ($iv === false || $tag === false || $cipher === false
            || strlen($iv) !== self::IV_LEN
            || strlen($tag) !== self::TAG_LEN) {
            throw new RuntimeException('Corrupted ciphertext.');
        }

        $plain = openssl_decrypt(
            $cipher,
            self::CIPHER,
            self::key(),
            OPENSSL_RAW_DATA,
            $iv,
            $tag
        );

        if ($plain === false) {
            throw new RuntimeException(
                'Decryption failed — data tampered with or wrong key.'
            );
        }

        return $plain;
    }

    /**
     * Check whether a value is in our encrypted format.
     */
    public static function isEncrypted(string $value): bool
    {
        return str_starts_with($value, self::VERSION . ':');
    }

    /**
     * Load and validate the encryption key from .env.
     * Cached in-process for performance.
     */
    private static function key(): string
    {
        static $cached = null;
        if ($cached !== null) return $cached;

        $hex = (string) env('APP_ENCRYPTION_KEY', '');
        if ($hex === '') {
            throw new RuntimeException(
                'APP_ENCRYPTION_KEY is not set in .env. ' .
                'Generate one with: php -r "echo bin2hex(random_bytes(32));"'
            );
        }

        if (strlen($hex) !== 64 || !ctype_xdigit($hex)) {
            throw new RuntimeException(
                'APP_ENCRYPTION_KEY must be 64 hex characters (32 bytes).'
            );
        }

        $key = hex2bin($hex);
        if ($key === false || strlen($key) !== 32) {
            throw new RuntimeException('APP_ENCRYPTION_KEY is invalid hex.');
        }

        $cached = $key;
        return $key;
    }
}