const busyAdapter = require('../../db/busyAdapter');
const dynamicConfig = require('../../config/dynamicConfig');
const logger = require('../../utils/logger');
const fs = require('fs').promises;
const path = require('path');
const { exec } = require('child_process');
const { promisify } = require('util');
const os = require('os');

const execAsync = promisify(exec);

async function execute(job) {
    logger.info('═══ Testing BUSY Connection ═══');

    try {
        const config = await dynamicConfig.loadBusyConfig(true);

        if (!config.busy_db_type) {
            throw new Error('BUSY database type not configured');
        }

        logger.info(`Config type: ${config.busy_db_type}`);

        switch (config.busy_db_type) {
            case 'xml_files':
                return await testXmlMode(config);
            case 'sqlserver':
                return await testSqlServer(config);
            case 'msaccess':
            case 'bds':
                return await testBdsConnection(config);
            default:
                throw new Error(`Unsupported type: ${config.busy_db_type}. Use xml_files, sqlserver, or msaccess.`);
        }
    } catch (err) {
        logger.error('BUSY test failed', { error: err.message });
        throw new Error(err.message);
    }
}

/**
 * Test direct connection to BUSY .bds file using Jet OLEDB 4.0
 * Connection string: Provider=Microsoft.Jet.OLEDB.4.0;Data Source=<path>\db.bds
 * Password: HelloWorld (BUSY's default internal password)
 */
/**
 * Test BDS connection using ODBC driver (matches PHP's working method)
 */
/**
 * Test BDS connection by calling the PHP backend endpoint
 * PHP has the ODBC driver that works with .bds files
 */
async function testBdsConnection(config) {
    const basePath = config.busy_access_path || '';
    const password = config.busy_access_password || 'ILoveMyINDIA';

    // Determine directory
    let baseDir = basePath;
    if (/\.(bds|mdb|accdb)$/i.test(basePath)) {
        baseDir = path.dirname(basePath);
    }

    logger.info(`Testing BDS via PHP: ${baseDir}`);

    // Verify directory exists
    try {
        await fs.access(baseDir);
    } catch {
        throw new Error(`Directory not found: ${baseDir}`);
    }

    // Verify db.bds exists
    const adminDb = path.join(baseDir, 'db.bds');
    try {
        const stats = await fs.stat(adminDb);
        logger.info(`✓ Admin DB: db.bds (${(stats.size / 1024).toFixed(0)} KB)`);
    } catch {
        throw new Error(`db.bds not found in ${baseDir}`);
    }

    // Find stock database
    const files = await fs.readdir(baseDir);
    const stockFiles = files.filter(f => /^db1\d+\.bds$/i.test(f)).sort().reverse();

    if (stockFiles.length > 0) {
        logger.info(`✓ Stock DB: ${stockFiles[0]}`);
    }

    // Call PHP backend to test the connection
    // PHP has the ODBC driver that works with .bds files
    const backendUrl = require('../../config').backend?.url || process.env.BACKEND_URL || 'http://localhost:8000/api';
    const baseUrl = backendUrl.replace('/api', '');
    const webhookSecret = require('../../config').backend?.webhookSecret || process.env.WEBHOOK_SECRET || '';

    const testUrl = `${baseUrl}/test-bds.php?path=${encodeURIComponent(baseDir)}&password=${encodeURIComponent(password)}&secret=${encodeURIComponent(webhookSecret)}`;

    logger.info(`Calling PHP endpoint: ${baseUrl}/test-bds.php`);

    const axios = require('axios');

    try {
        const response = await axios.get(testUrl, { timeout: 30000 });
        const result = response.data;

        logger.info(`PHP response: admin=${result.admin_connected}, stock=${result.stock_connected}, tables=${result.table_count}`);

        if (!result.success) {
            throw new Error(result.error || 'Connection failed');
        }

        return {
            success: true,
            busyReference: `TEST-BDS-${Date.now()}`,
            responseData: {
                success: true,
                mode: 'bds_direct',
                base_dir: baseDir,
                admin_db: result.admin_db,
                stock_db: result.stock_db,
                admin_connected: result.admin_connected,
                stock_connected: result.stock_connected,
                driver: 'Microsoft Access Driver (ODBC)',
                table_count: result.table_count || 0,
                admin_tables: result.admin_tables || [],
                stock_tables: result.stock_tables || [],
                master_table: result.master_table || null,
                sample_data: result.sample_data || null,
                message: result.message || 'Connected',
                tested_at: new Date().toISOString(),
            },
        };
    } catch (err) {
        const errMsg = err.response?.data?.error || err.message || 'Unknown error';
        logger.error(`PHP test failed: ${errMsg}`);
        throw new Error(`BDS connection failed: ${errMsg}`);
    }
}

/**
 * Build PowerShell script using ODBC driver (matches your working PHP code)
 *
 * PHP equivalent:
 *   $dsn = "odbc:Driver={Microsoft Access Driver (*.mdb, *.accdb)};Dbq=$path;Uid=Admin;Pwd=$password;"
 */
function buildOdbcTestScript(adminDbPath, stockDbPath, password) {
    const escapedAdmin = adminDbPath.replace(/'/g, "''").replace(/\\/g, '\\\\');
    const escapedStock = stockDbPath ? stockDbPath.replace(/'/g, "''").replace(/\\/g, '\\\\') : '';
    const escapedPwd = (password || 'HelloWorld').replace(/'/g, "''");

    return `
$ErrorActionPreference = 'Stop'

$result = @{
    admin_connected = $false
    stock_connected = $false
    table_count = 0
    sample_tables = @()
    admin_tables = @()
    stock_tables = @()
    error = ""
}

# ═══ Test Admin Database (db.bds) ═══
try {
    $connStr = "Driver={Microsoft Access Driver (*.mdb, *.accdb)};Dbq=${escapedAdmin};Uid=Admin;Pwd=${escapedPwd};"
    $conn = New-Object System.Data.Odbc.OdbcConnection($connStr)
    $conn.Open()

    $result.admin_connected = $true

    # Get tables
    $dt = $conn.GetSchema("Tables")
    $tables = @()
    foreach ($row in $dt.Rows) {
        $tblName = $row["TABLE_NAME"]
        $tblType = $row["TABLE_TYPE"]
        if ($tblType -eq "TABLE" -and $tblName -notlike "MSys*" -and $tblName -notlike "~*") {
            $tables += $tblName
        }
    }
    $result.admin_tables = @($tables | Select-Object -First 20)
    $result.table_count += $tables.Count

    $conn.Close()
    $conn.Dispose()
}
catch {
    $result.error = "Admin DB: $($_.Exception.Message)"
}

# ═══ Test Stock Database (db1XXXX.bds) ═══
if ("${escapedStock}" -ne "") {
    try {
        $connStr2 = "Driver={Microsoft Access Driver (*.mdb, *.accdb)};Dbq=${escapedStock};Uid=Admin;Pwd=${escapedPwd};"
        $conn2 = New-Object System.Data.Odbc.OdbcConnection($connStr2)
        $conn2.Open()

        $result.stock_connected = $true

        $dt2 = $conn2.GetSchema("Tables")
        $tables2 = @()
        foreach ($row in $dt2.Rows) {
            $tblName = $row["TABLE_NAME"]
            $tblType = $row["TABLE_TYPE"]
            if ($tblType -eq "TABLE" -and $tblName -notlike "MSys*" -and $tblName -notlike "~*") {
                $tables2 += $tblName
            }
        }
        $result.stock_tables = @($tables2 | Select-Object -First 20)
        $result.table_count += $tables2.Count

        $conn2.Close()
        $conn2.Dispose()
    }
    catch {
        if ($result.error -ne "") { $result.error += " | " }
        $result.error += "Stock DB: $($_.Exception.Message)"
    }
}

$result.sample_tables = @(($result.admin_tables + $result.stock_tables) | Select-Object -First 30)

$result | ConvertTo-Json -Compress
exit 0
`.trim();
}

/**
 * Build PowerShell script to test BDS connection
 * Matches the VBA connection method:
 *   Provider=Microsoft.Jet.OLEDB.4.0
 *   Data Source=<path>\db.bds
 *   Jet OLEDB:Database Password=HelloWorld
 */
function buildBdsTestScript(bdsPath) {
    const escapedPath = bdsPath.replace(/'/g, "''");

    return `
$ErrorActionPreference = 'Stop'

try {
    $conn = New-Object -ComObject ADODB.Connection
    $conn.Provider = "Microsoft.Jet.OLEDB.4.0"
    $conn.ConnectionString = "Data Source=${escapedPath}"
    $conn.Properties.Item("Jet OLEDB:Database Password") = "ILoveMyINDIA"
    $conn.CursorLocation = 3
    $conn.Open()

    # Get table list
    $schema = $conn.OpenSchema(20)
    $tables = @()

    while (-not $schema.EOF) {
        $type = $schema.Fields.Item("TABLE_TYPE").Value
        $name = $schema.Fields.Item("TABLE_NAME").Value

        if ($type -eq "TABLE" -and $name -notlike "MSys*" -and $name -notlike "~*") {
            $tables += $name
        }
        $schema.MoveNext()
    }
    $schema.Close()

    # Build result
    $result = @{
        connected = $true
        table_count = $tables.Count
        sample_tables = $tables | Select-Object -First 30
        provider = "Microsoft.Jet.OLEDB.4.0"
        bds_file = "${escapedPath}"
    }

    $conn.Close()

    # Output as JSON
    $result | ConvertTo-Json -Compress
    exit 0
}
catch {
    Write-Output "ERROR: $($_.Exception.Message)"
    exit 1
}
`.trim();
}

/**
 * Test XML file watcher mode
 */
async function testXmlMode(config) {
    const watchDir = config.busy_xml_output_dir || 'C:\\BUSY_Imports';

    logger.info(`Testing XML File mode: ${watchDir}`);

    try {
        await fs.access(watchDir);
        logger.info('✓ Folder exists');
    } catch {
        try {
            await fs.mkdir(watchDir, { recursive: true });
            logger.info('✓ Folder created');
        } catch (mkdirErr) {
            throw new Error(`Cannot create folder: ${watchDir}. ${mkdirErr.message}`);
        }
    }

    const testFile = path.join(watchDir, `.middleware_test_${Date.now()}`);
    try {
        await fs.writeFile(testFile, 'test');
        await fs.unlink(testFile);
        logger.info('✓ Folder is writable');
    } catch (err) {
        throw new Error(`Folder not writable: ${err.message}`);
    }

    const files = await fs.readdir(watchDir);
    const xmlFiles = files.filter(f => {
        const ext = path.extname(f).toLowerCase();
        return ext === '.dat' || ext === '.xml';
    });

    logger.info(`Found ${xmlFiles.length} XML/DAT files`);

    let sampleValid = false;
    if (xmlFiles.length > 0) {
        try {
            const content = await fs.readFile(path.join(watchDir, xmlFiles[0]), 'utf8');
            sampleValid = content.trim().startsWith('<?xml') || content.includes('<BusyData');
            if (sampleValid) logger.info(`✓ Valid BUSY XML: ${xmlFiles[0]}`);
        } catch {}
    }

    return {
        success: true,
        busyReference: `TEST-XML-${Date.now()}`,
        responseData: {
            success: true,
            mode: 'xml_files',
            watch_folder: watchDir,
            folder_accessible: true,
            folder_writable: true,
            xml_files_found: xmlFiles.length,
            sample_files: xmlFiles.slice(0, 10),
            sample_valid_format: sampleValid,
            message: xmlFiles.length > 0
                ? `Ready! Found ${xmlFiles.length} XML files.`
                : 'Folder ready. Export data from BUSY to sync.',
            tested_at: new Date().toISOString(),
        },
    };
}

/**
 * Test SQL Server connection
 */
async function testSqlServer(config) {
    logger.info(`Testing SQL Server: ${config.busy_db_server}`);

    try {
        await busyAdapter.close();
        await busyAdapter.initialize(config);
        const result = await busyAdapter.testConnection();

        if (!result.success) {
            throw new Error(result.error || 'Connection failed');
        }

        return {
            success: true,
            busyReference: `TEST-SQL-${Date.now()}`,
            responseData: {
                ...result,
                mode: 'sqlserver',
                tested_at: new Date().toISOString(),
            },
        };
    } catch (err) {
        throw new Error(`SQL Server failed: ${err.message}`);
    }
}

module.exports = { execute };





















// const busyAdapter = require('../../db/busyAdapter');
// const dynamicConfig = require('../../config/dynamicConfig');
// const logger = require('../../utils/logger');
// const fs = require('fs').promises;
// const path = require('path');

// async function execute(job) {
//     logger.info('═══ Testing BUSY Connection ═══');

//     try {
//         const config = await dynamicConfig.loadBusyConfig(true);

//         if (!config.busy_db_type) {
//             throw new Error('BUSY database type not configured');
//         }

//         logger.info(`Config type: ${config.busy_db_type}`);

//         // Support 3 modes
//         switch (config.busy_db_type) {
//             case 'xml_files':
//                 return await testXmlMode(config);
//             case 'sqlserver':
//                 return await testSqlServer(config);
//             case 'msaccess':
//                 // Legacy - redirect to XML mode with warning
//                 logger.warn('msaccess mode deprecated, using xml_files mode');
//                 return await testXmlMode({
//                     ...config,
//                     busy_xml_output_dir: config.busy_xml_output_dir || 'C:\\BUSY_Imports',
//                 });
//             default:
//                 throw new Error(`Unsupported database type: ${config.busy_db_type}. Use 'xml_files' or 'sqlserver'.`);
//         }
//     } catch (err) {
//         logger.error('BUSY test failed', { error: err.message });
//         throw new Error(err.message);
//     }
// }

// async function testXmlMode(config) {
//     const watchDir = config.busy_xml_output_dir || 'C:\\BUSY_Imports';

//     logger.info(`Testing XML File mode: ${watchDir}`);

//     // Ensure folder exists (create if missing)
//     try {
//         await fs.access(watchDir);
//         logger.info('✓ Folder exists');
//     } catch (err) {
//         try {
//             await fs.mkdir(watchDir, { recursive: true });
//             logger.info('✓ Folder created');
//         } catch (mkdirErr) {
//             throw new Error(`Cannot create folder: ${watchDir}. ${mkdirErr.message}`);
//         }
//     }

//     // Test write access
//     const testFile = path.join(watchDir, `.middleware_test_${Date.now()}`);
//     try {
//         await fs.writeFile(testFile, 'test');
//         await fs.unlink(testFile);
//         logger.info('✓ Folder is writable');
//     } catch (err) {
//         throw new Error(`Folder not writable: ${err.message}`);
//     }

//     // List XML/DAT files
//     const files = await fs.readdir(watchDir);
//     const xmlFiles = files.filter(f => {
//         const ext = path.extname(f).toLowerCase();
//         return ext === '.dat' || ext === '.xml';
//     });

//     logger.info(`Found ${xmlFiles.length} XML/DAT files`);

//     // Try to peek into first file to validate format
//     let sampleValid = false;
//     let sampleError = null;

//     if (xmlFiles.length > 0) {
//         try {
//             const samplePath = path.join(watchDir, xmlFiles[0]);
//             const content = await fs.readFile(samplePath, 'utf8');

//             // Check if content looks like BUSY XML
//             if (content.trim().startsWith('<?xml') || content.includes('<BusyData')) {
//                 sampleValid = true;
//                 logger.info(`✓ Sample file has valid BUSY XML format: ${xmlFiles[0]}`);
//             } else {
//                 sampleError = 'File does not appear to be BUSY XML format';
//                 logger.warn(sampleError);
//             }
//         } catch (err) {
//             sampleError = err.message;
//         }
//     }

//     return {
//         success: true,
//         busyReference: `TEST-XML-${Date.now()}`,
//         responseData: {
//             success: true,
//             mode: 'xml_files',
//             watch_folder: watchDir,
//             folder_accessible: true,
//             folder_writable: true,
//             xml_files_found: xmlFiles.length,
//             sample_files: xmlFiles.slice(0, 10),
//             sample_valid_format: sampleValid,
//             sample_error: sampleError,
//             message: xmlFiles.length > 0
//                 ? `Ready! Found ${xmlFiles.length} XML files. Middleware will auto-process them.`
//                 : 'Folder ready. Export data from BUSY 21 to this folder to sync.',
//             tested_at: new Date().toISOString(),
//         },
//     };
// }

// async function testSqlServer(config) {
//     logger.info(`Testing SQL Server: ${config.busy_db_server}`);

//     try {
//         await busyAdapter.close();
//         await busyAdapter.initialize(config);
//         const result = await busyAdapter.testConnection();

//         if (!result.success) {
//             throw new Error(result.error || 'Connection failed');
//         }

//         return {
//             success: true,
//             busyReference: `TEST-SQL-${Date.now()}`,
//             responseData: {
//                 ...result,
//                 mode: 'sqlserver',
//                 tested_at: new Date().toISOString(),
//             },
//         };
//     } catch (err) {
//         throw new Error(`SQL Server connection failed: ${err.message}`);
//     }
// }

// module.exports = { execute };