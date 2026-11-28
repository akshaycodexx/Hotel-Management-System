<?php

declare(strict_types=1);

namespace App\Core;

use Monolog\Handler\RotatingFileHandler;
use Monolog\Logger as MonoLogger;
use Monolog\Formatter\LineFormatter;

/**
 * Application logger — Monolog wrapper
 */
class Logger
{
    private static ?MonoLogger $logger = null;

    private static function instance(): MonoLogger
    {
        if (self::$logger === null) {
            self::$logger = new MonoLogger(config('app.name', 'App'));

            $path = BASE_PATH . '/' . config('app.log.path', 'storage/logs');
            if (!is_dir($path)) {
                @mkdir($path, 0755, true);
            }

            $handler = new RotatingFileHandler(
                $path . '/app.log',
                (int) config('app.log.max_files', 30),
                self::mapLevel(config('app.log.level', 'info'))
            );

            $handler->setFormatter(new LineFormatter(
                "[%datetime%] %level_name%: %message% %context%\n",
                'Y-m-d H:i:s',
                true,
                true
            ));

            self::$logger->pushHandler($handler);
        }

        return self::$logger;
    }

    private static function mapLevel(string $level): int
    {
        return match (strtolower($level)) {
            'debug'     => MonoLogger::DEBUG,
            'info'      => MonoLogger::INFO,
            'notice'    => MonoLogger::NOTICE,
            'warning'   => MonoLogger::WARNING,
            'error'     => MonoLogger::ERROR,
            'critical'  => MonoLogger::CRITICAL,
            'alert'     => MonoLogger::ALERT,
            'emergency' => MonoLogger::EMERGENCY,
            default     => MonoLogger::INFO,
        };
    }

    public static function debug(string $msg, array $ctx = []): void
    {
        self::instance()->debug($msg, $ctx);
    }

    public static function info(string $msg, array $ctx = []): void
    {
        self::instance()->info($msg, $ctx);
    }

    public static function warning(string $msg, array $ctx = []): void
    {
        self::instance()->warning($msg, $ctx);
    }

    public static function error(string $msg, array $ctx = []): void
    {
        self::instance()->error($msg, $ctx);
    }

    public static function critical(string $msg, array $ctx = []): void
    {
        self::instance()->critical($msg, $ctx);
    }
}