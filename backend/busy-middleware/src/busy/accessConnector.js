const { exec } = require('child_process');
const { promisify } = require('util');
const path = require('path');
const fs = require('fs').promises;
const os = require('os');
const logger = require('../utils/logger');

const execAsync = promisify(exec);

/**
 * MS Access Database Connector using PowerShell + ADO.NET
 * More reliable than node-adodb for BUSY .accdb files
 */
class AccessConnector {
    constructor() {
        this.filePath = null;
        this.password = null;
        this.provider = null;
    }

    async initialize(filePath, password = '') {
        this.filePath = filePath;
        this.password = password;

        // Verify file exists
        try {
            await fs.access(filePath);
        } catch (err) {
            throw new Error(`Access file not found: ${filePath}`);
        }

        // Determine provider
        const isAccdb = filePath.toLowerCase().endsWith('.accdb');
        this.provider = isAccdb
            ? 'Microsoft.ACE.OLEDB.12.0'
            : 'Microsoft.Jet.OLEDB.4.0';

        logger.info(`Access connector initialized: ${filePath} (${this.provider})`);
    }

    /**
     * Build the OLE DB connection string
     */
    buildConnectionString() {
        let cs = `Provider=${this.provider};Data Source=${this.filePath};Persist Security Info=False;`;
        if (this.password) {
            cs += `Jet OLEDB:Database Password=${this.password};`;
        }
        return cs;
    }

    /**
     * Execute a SELECT query and return results
     */
    async query(sqlQuery) {
        const tempFile = path.join(
            os.tmpdir(),
            `busy_query_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.json`
        );

        const psScript = this.buildPowerShellScript(sqlQuery, tempFile);
        const psFile = path.join(
            os.tmpdir(),
            `busy_query_${Date.now()}.ps1`
        );

        try {
            // Write PowerShell script to file
            await fs.writeFile(psFile, psScript, 'utf16le');

            // Execute PowerShell (use 64-bit powershell.exe)
            const powershellPath = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';

            const { stdout, stderr } = await execAsync(
                `"${powershellPath}" -ExecutionPolicy Bypass -NoProfile -File "${psFile}"`,
                {
                    maxBuffer: 50 * 1024 * 1024, // 50MB max
                    timeout: 60000, // 60 second timeout
                }
            );

            if (stderr && stderr.trim()) {
                logger.warn('PowerShell stderr:', stderr);
            }

            // Read results from temp file
            const resultsJson = await fs.readFile(tempFile, 'utf8');

            if (!resultsJson || resultsJson.trim() === '') {
                return [];
            }

            const results = JSON.parse(resultsJson);
            return Array.isArray(results) ? results : [results];

        } catch (err) {
            const errorMsg = err.stderr || err.message || String(err);

            // Provide helpful hints
            if (errorMsg.includes('provider') || errorMsg.includes('not registered')) {
                throw new Error(
                    'Microsoft Access Database Engine not installed or wrong architecture. ' +
                    'Install "Microsoft Access Database Engine 2016 Redistributable (64-bit)" from Microsoft.'
                );
            }
            if (errorMsg.includes('permission') || errorMsg.includes('denied')) {
                throw new Error(`Permission denied accessing ${this.filePath}`);
            }
            if (errorMsg.includes('being used') || errorMsg.includes('exclusive')) {
                throw new Error(
                    'File is locked by another process. ' +
                    'Close BUSY or configure it for multi-user access.'
                );
            }
            if (errorMsg.includes('does not exist') || errorMsg.includes('cannot find')) {
                throw new Error(`Table or column not found. Query: ${sqlQuery.substring(0, 100)}`);
            }

            throw new Error(`Access query failed: ${errorMsg.substring(0, 500)}`);
        } finally {
            // Cleanup temp files
            try {
                await fs.unlink(psFile);
                await fs.unlink(tempFile);
            } catch { /* ignore */ }
        }
    }

    /**
     * Build PowerShell script that queries Access and outputs JSON
     */
    buildPowerShellScript(sqlQuery, outputFile) {
        // Escape single quotes in SQL for PowerShell
        const escapedSql = sqlQuery.replace(/'/g, "''");
        const escapedConn = this.buildConnectionString().replace(/'/g, "''");
        const escapedOutput = outputFile.replace(/'/g, "''");

        return `
$ErrorActionPreference = 'Stop'

try {
    $connString = '${escapedConn}'
    $conn = New-Object -ComObject ADODB.Connection
    $conn.Open($connString)

    $rs = New-Object -ComObject ADODB.Recordset
    $rs.CursorLocation = 3
    $rs.Open('${escapedSql}', $conn, 3, 1)

    $results = @()

    if (-not $rs.EOF) {
        while (-not $rs.EOF) {
            $row = @{}
            for ($i = 0; $i -lt $rs.Fields.Count; $i++) {
                $field = $rs.Fields.Item($i)
                $value = $field.Value

                if ($value -is [DBNull] -or $null -eq $value) {
                    $value = $null
                } elseif ($value -is [datetime]) {
                    $value = $value.ToString('yyyy-MM-ddTHH:mm:ss')
                } elseif ($value -is [decimal] -or $value -is [double] -or $value -is [float]) {
                    $value = [double]$value
                } elseif ($value -is [bool]) {
                    $value = [bool]$value
                } else {
                    $value = $value.ToString()
                }

                $row[$field.Name] = $value
            }
            $results += $row
            $rs.MoveNext()
        }
    }

    $rs.Close()
    $conn.Close()

    # Convert to JSON and write to file
    $json = $results | ConvertTo-Json -Depth 5 -Compress
    if (-not $json) { $json = '[]' }

    # Handle single result (not array)
    if ($json -notlike '[*') {
        $json = '[' + $json + ']'
    }

    [System.IO.File]::WriteAllText('${escapedOutput}', $json, [System.Text.Encoding]::UTF8)
    exit 0
}
catch {
    $errMsg = $_.Exception.Message
    [System.Console]::Error.WriteLine($errMsg)
    exit 1
}
finally {
    if ($rs -and $rs.State -ne 0) { try { $rs.Close() } catch {} }
    if ($conn -and $conn.State -ne 0) { try { $conn.Close() } catch {} }
}
`.trim();
    }

    /**
     * Get list of user tables in database
     */
    async getTables() {
        const psScript = `
$ErrorActionPreference = 'Stop'
try {
    $connString = '${this.buildConnectionString().replace(/'/g, "''")}'
    $conn = New-Object -ComObject ADODB.Connection
    $conn.Open($connString)

    $schema = $conn.OpenSchema(20)
    $tables = @()

    while (-not $schema.EOF) {
        $type = $schema.Fields.Item('TABLE_TYPE').Value
        if ($type -eq 'TABLE') {
            $tables += $schema.Fields.Item('TABLE_NAME').Value
        }
        $schema.MoveNext()
    }

    $schema.Close()
    $conn.Close()

    $tables -join "|||"
}
catch {
    [System.Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
`.trim();

        const psFile = path.join(os.tmpdir(), `busy_tables_${Date.now()}.ps1`);

        try {
            await fs.writeFile(psFile, psScript, 'utf16le');

            const { stdout } = await execAsync(
                `"C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -ExecutionPolicy Bypass -NoProfile -File "${psFile}"`,
                { maxBuffer: 10 * 1024 * 1024, timeout: 30000 }
            );

            const tables = stdout.trim().split('|||').filter(t => t && !t.startsWith('MSys'));
            return tables;
        } finally {
            try { await fs.unlink(psFile); } catch { /* ignore */ }
        }
    }

    async close() {
        // Nothing to close for our approach
    }
}

module.exports = AccessConnector;