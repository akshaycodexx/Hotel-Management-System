<?php

declare(strict_types=1);

namespace App\Core;

use PDO;
use PDOException;
use PDOStatement;
use RuntimeException;

/**
 * Database wrapper — singleton PDO connection
 */
class Database
{
    private static ?self $instance = null;
    private ?PDO $pdo = null;
    private array $config;

    private function __construct()
    {
        $this->config = require BASE_PATH . '/config/database.php';
        $this->connect();
    }

    public static function getInstance(): self
    {
        if (self::$instance === null) {
            self::$instance = new self();
        }
        return self::$instance;
    }

    /**
     * Generate standard UUID v4 / GUID string
     */
    public static function newGuid(): string
    {
        return function_exists('generate_uuid') ? generate_uuid() : \Ramsey\Uuid\Uuid::uuid4()->toString();
    }

    public function pdo(): PDO
    {
        if ($this->pdo === null) {
            $this->connect();
        }
        return $this->pdo;
    }

    /**
     * Connect to database with retry logic
     */
    private function connect(): void
    {
        $attempts = 0;
        $maxAttempts = $this->config['pool']['retry_attempts'] ?? 3;
        $delay = $this->config['pool']['retry_delay_ms'] ?? 500;

        while ($attempts < $maxAttempts) {
            try {
                $dsn = $this->buildDsn();

                Logger::debug("Connecting to database: {$dsn}");

                $this->pdo = new PDO(
                    $dsn,
                    $this->config['username'],
                    $this->config['password'],
                    $this->config['options']
                );

                return;
            } catch (PDOException $e) {
                $attempts++;
                Logger::warning("DB connection attempt {$attempts} failed: " . $e->getMessage());

                if ($attempts >= $maxAttempts) {
                    Logger::error('Database connection failed after all retries.', [
                        'dsn' => $this->buildDsn(),
                        'error' => $e->getMessage(),
                    ]);
                    throw new RuntimeException(
                        'Could not connect to database: ' . $e->getMessage(),
                        (int)$e->getCode()
                    );
                }

                usleep($delay * 1000);
            }
        }
    }

    /**
     * Build DSN string for SQL Server
     * Matches the format that sqlcmd -S localhost\MSSQLSVR01 -C uses
     */
    private function buildDsn(): string
    {
        $host = $this->config['host'];
        $port = $this->config['port'] ?? null;
        $database = $this->config['database'];

        // Build server string
        if (!empty($port)) {
            // TCP with explicit port: Server=host,port
            $serverString = "{$host},{$port}";
        } else {
            // Named instance or hostname: Server=localhost\INSTANCE
            $serverString = $host;
        }

        // Base DSN
        $dsn = "sqlsrv:Server={$serverString};Database={$database}";

        // Trust certificate (equivalent to -C flag in sqlcmd)
        if ($this->config['trust_cert']) {
            $dsn .= ';TrustServerCertificate=true';
        }

        // Additional options
        $dsn .= ';Encrypt=true';
        $dsn .= ';LoginTimeout=15';
        $dsn .= ';ConnectionPooling=false';

        return $dsn;
    }

    /**
     * Execute a query with parameters and return statement
     */
    public function query(string $sql, array $params = []): PDOStatement
    {
        try {
            $stmt = $this->pdo()->prepare($sql);
            $this->bindParams($stmt, $params);
            $stmt->execute();
            return $stmt;
        } catch (\PDOException $e) {
        // ─── TEMPORARY DEBUG ───
        error_log('════════ DB ERROR ════════');
        error_log('MSG:    ' . $e->getMessage());
        error_log('SQL:    ' . preg_replace('/\s+/', ' ', $sql ?? '(unknown)'));
        error_log('PARAMS: ' . json_encode($params ?? []));
        $trace = $e->getTrace();
        for ($i = 0; $i < 8 && $i < count($trace); $i++) {
            $f = $trace[$i];
            error_log(sprintf(
                '  #%d %s:%d %s%s%s()',
                $i,
                basename($f['file'] ?? '?'),
                $f['line'] ?? 0,
                $f['class'] ?? '',
                $f['type'] ?? '',
                $f['function'] ?? ''
            ));
        }
        error_log('══════════════════════════');
        
        throw new \RuntimeException('Database query failed: ' . $e->getMessage());
    }
        // } catch (PDOException $e) {
        //     Logger::error('Query failed', [
        //         'sql'    => $sql,
        //         'params' => $params,
        //         'error'  => $e->getMessage(),
        //     ]);
        //     throw new RuntimeException(
        //         'Database query failed: ' . $e->getMessage(),
        //         (int)$e->getCode()
        //     );
        // }
    }

    public function fetchOne(string $sql, array $params = []): ?array
    {
        $result = $this->query($sql, $params)->fetch();
        return $result ?: null;
    }

    public function fetch(string $sql, array $params = []): ?array
    {
        return $this->fetchOne($sql, $params);
    }

    public function fetchAll(string $sql, array $params = []): array
    {
        return $this->query($sql, $params)->fetchAll();
    }

    public function fetchColumn(string $sql, array $params = []): mixed
    {
        $result = $this->query($sql, $params)->fetchColumn();
        return $result === false ? null : $result;
    }

    public function execute(string $sql, array $params = []): int
    {
        return $this->query($sql, $params)->rowCount();
    }

    /**
     * Execute a stored procedure and return all result sets
     */
    public function callProcedure(string $procName, array $params = []): array
    {
        $placeholders = [];
        foreach ($params as $key => $_) {
            $placeholders[] = ':' . ltrim((string)$key, '@:');
        }

        $sql = "EXEC {$procName} " . implode(', ', array_map(
            fn($k, $p) => (str_starts_with($k, '@') ? $k : '@' . $k) . ' = ' . $p,
            array_keys($params),
            $placeholders
        ));

        try {
            $stmt = $this->pdo()->prepare($sql);
            foreach ($params as $key => $value) {
                $paramName = ':' . ltrim((string)$key, '@:');
                $this->bindParamByType($stmt, $paramName, $value);
            }
            $stmt->execute();

            $results = [];
            do {
                if ($stmt->columnCount() > 0) {
                    $results[] = $stmt->fetchAll();
                }
            } while ($stmt->nextRowset());

            return $results;
        } catch (PDOException $e) {
            Logger::error("Stored procedure {$procName} failed", [
                'params' => $params,
                'error'  => $e->getMessage(),
                'code'   => $e->getCode(),
            ]);

            // Convert SQLSTATE codes to proper error codes
            $errorCode = $e->getCode();
            if (!is_numeric($errorCode) || (int)$errorCode < 100 || (int)$errorCode > 599) {
                $errorCode = 500;
            }

            throw new RuntimeException(
                "Procedure {$procName} failed: " . $e->getMessage(),
                (int) $errorCode
            );
        }
    }

    private function bindParams(PDOStatement $stmt, array $params): void
    {
        foreach ($params as $key => $value) {
            $paramName = is_int($key) ? $key + 1 : ':' . ltrim((string)$key, ':');
            $this->bindParamByType($stmt, $paramName, $value);
        }
    }

    private function bindParamByType(
        PDOStatement $stmt,
        string|int $param,
        mixed $value
    ): void {
        $type = match (true) {
            is_null($value)  => PDO::PARAM_NULL,
            is_bool($value)  => PDO::PARAM_BOOL,
            is_int($value)   => PDO::PARAM_INT,
            default          => PDO::PARAM_STR,
        };

        $stmt->bindValue($param, $value, $type);
    }

    public function beginTransaction(): bool
    {
        return $this->pdo()->beginTransaction();
    }

    public function commit(): bool
    {
        return $this->pdo()->commit();
    }

    public function rollback(): bool
    {
        if ($this->pdo()->inTransaction()) {
            return $this->pdo()->rollBack();
        }
        return false;
    }

    public function transaction(callable $callback): mixed
    {
        $this->beginTransaction();
        try {
            $result = $callback($this);
            $this->commit();
            return $result;
        } catch (\Throwable $e) {
            $this->rollback();
            throw $e;
        }
    }

    public function lastInsertId(): string|false
    {
        return $this->pdo()->lastInsertId();
    }

    private function __clone() {}
}