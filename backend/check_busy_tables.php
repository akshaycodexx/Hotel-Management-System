<?php
$dsn = "odbc:Driver={Microsoft Access Driver (*.mdb, *.accdb)};Dbq=C:\\BusyWin\\DATA\\COMP0001\\db12026.bds;Uid=Admin;Pwd=ILoveMyINDIA;";
try {
    $pdo = new PDO($dsn);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    
    // Check all MasterType = 1 (Account Groups)
    $stmt = $pdo->query("SELECT Code, Name, ParentGrp FROM MASTER1 WHERE MasterType = 1 ORDER BY Name");
    echo "--- Account Groups (MasterType 1) ---\n";
    foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
        echo "Code: {$r['Code']} | Name: {$r['Name']} | ParentGrp: {$r['ParentGrp']}\n";
    }

} catch (Exception $e) {
    echo "Error: " . $e->getMessage() . "\n";
}
