param(
    [string]$FilePath = "C:\BusyWin\DATA\COMP0001\db12026.bds",
    [string]$Password = "ILoveMyINDIA"
)

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "   BUSY 21 Restaurant Masters Direct Database Synchronizer" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host ""

if (-not (Test-Path $FilePath)) {
    Write-Host "ERROR: BUSY Database file not found at: $FilePath" -ForegroundColor Red
    exit 1
}

$prov = "Microsoft.ACE.OLEDB.12.0"
$conn = New-Object System.Data.OleDb.OleDbConnection
$conn.ConnectionString = "Provider=$prov;Data Source=$FilePath;Jet OLEDB:Database Password=$Password;"

$connected = $false
$retryCount = 0

while (-not $connected) {
    try {
        $conn.Open()
        $connected = $true
        Write-Host "SUCCESS: Connected to BUSY Database ($FilePath)" -ForegroundColor Green
    } catch {
        $msg = $_.Exception.Message
        if ($msg -match "already opened exclusively" -or $msg -match "file already in use") {
            $retryCount++
            Write-Host ""
            Write-Host "NOTICE: BUSY 21 is currently OPEN and locking the database." -ForegroundColor Yellow
            Write-Host "Please CLOSE BUSY 21 on your screen, then press Enter to continue..." -ForegroundColor White
            Read-Host
        } else {
            Write-Host "Connection Error: $msg" -ForegroundColor Red
            exit 1
        }
    }
}

try {
    # ─── 0. Dynamic Next Available Code in Master1 ───
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = "SELECT MAX(Code) FROM [Master1]"
    $maxVal = $cmd.ExecuteScalar()
    $nextCode = [int]$maxVal + 1
    if ($nextCode -lt 2100) { $nextCode = 2100 }

    # ─── 1. Item Groups Definition ───
    $groups = @(
        "Piece", "Biryani", "Chicken", "Curries", "Drinks", 
        "Snacks", "Pizza", "Chinese", "Tandoori", "Kabab", 
        "Roti", "Ice Cream", "Desserts", "Starters", "Others"
    )

    $groupMap = @{}
    $groupMap["General"] = 401

    Write-Host "`nSyncing Item Groups into BUSY..." -ForegroundColor Cyan
    foreach ($gName in $groups) {
        # Check if group exists by Name (Access SQL is case-insensitive)
        $cmd = $conn.CreateCommand()
        $safeGroupName = $gName.Replace("'", "''")
        $cmd.CommandText = "SELECT Code FROM [Master1] WHERE MasterType=5 AND Name = '$safeGroupName'"
        $existingCode = $cmd.ExecuteScalar()

        if ($existingCode) {
            $groupMap[$gName] = [int]$existingCode
            Write-Host "  = Group exists: $gName (Code: $existingCode)" -ForegroundColor Gray
        } else {
            $gCode = $nextCode
            $nextCode++

            # Insert into Master1
            $cmd = $conn.CreateCommand()
            $cmd.CommandText = "INSERT INTO [Master1] (Code, MasterType, Name, PrintName, ParentGrp, CreatedBy, CreationTime, ModifiedBy, ModificationTime) VALUES ($gCode, 5, '$safeGroupName', '$safeGroupName', 401, 'RMS', Now(), 'RMS', Now())"
            $cmd.ExecuteNonQuery() | Out-Null

            # Insert into Help1
            $cmd = $conn.CreateCommand()
            $cmd.CommandText = "INSERT INTO [Help1] (RecType, NameAlias, Code, MasterType, NameOrAlias, ParentGroup, Status) VALUES (1, '$safeGroupName', $gCode, 5, 1, 401, 1)"
            $cmd.ExecuteNonQuery() | Out-Null

            $groupMap[$gName] = $gCode
            Write-Host "  + Inserted Group: $gName (Code: $gCode)" -ForegroundColor Green
        }
    }

    # ─── 2. Units in BUSY ───
    $unitPcs = 1186
    $unitKgs = 1187

    # ─── 3. Menu Items Definition ───
    $items = @(
        # Biryani
        @{ Name = "Chicken Dum Biryani"; Group = "Biryani"; Unit = $unitPcs; Sale = 220; Purc = 150; MRP = 250 },
        @{ Name = "Chicken Biryani (Half Plate)"; Group = "Biryani"; Unit = $unitPcs; Sale = 120; Purc = 80; MRP = 130 },
        @{ Name = "Chicken Biryani (Full Plate)"; Group = "Biryani"; Unit = $unitPcs; Sale = 220; Purc = 150; MRP = 250 },
        @{ Name = "Chicken Biryani (Family Pack)"; Group = "Biryani"; Unit = $unitPcs; Sale = 399; Purc = 280; MRP = 450 },
        @{ Name = "Mutton Biryani"; Group = "Biryani"; Unit = $unitPcs; Sale = 480; Purc = 350; MRP = 520 },
        @{ Name = "Mutton Biryani (Half Plate)"; Group = "Biryani"; Unit = $unitPcs; Sale = 280; Purc = 200; MRP = 300 },
        @{ Name = "Egg Biryani"; Group = "Biryani"; Unit = $unitPcs; Sale = 140; Purc = 90; MRP = 160 },
        @{ Name = "Veg Biryani"; Group = "Biryani"; Unit = $unitPcs; Sale = 110; Purc = 70; MRP = 130 },

        # Chicken & Starters
        @{ Name = "CHICKEN"; Group = "Chicken"; Unit = $unitKgs; Sale = 250; Purc = 250; MRP = 260 },
        @{ Name = "Chicken Fry"; Group = "Chicken"; Unit = $unitPcs; Sale = 240; Purc = 160; MRP = 260 },
        @{ Name = "Tandoori Chicken (Half)"; Group = "Tandoori"; Unit = $unitPcs; Sale = 220; Purc = 150; MRP = 240 },
        @{ Name = "Tandoori Chicken (Full)"; Group = "Tandoori"; Unit = $unitPcs; Sale = 390; Purc = 270; MRP = 420 },
        @{ Name = "Chicken Tikka"; Group = "Tandoori"; Unit = $unitPcs; Sale = 320; Purc = 220; MRP = 350 },
        @{ Name = "Paneer Tikka"; Group = "Starters"; Unit = $unitPcs; Sale = 280; Purc = 180; MRP = 300 },
        @{ Name = "Veg Spring Roll"; Group = "Starters"; Unit = $unitPcs; Sale = 180; Purc = 110; MRP = 200 },
        @{ Name = "Seekh Kabab"; Group = "Kabab"; Unit = $unitPcs; Sale = 260; Purc = 170; MRP = 280 },
        @{ Name = "Chicken Seekh Kabab"; Group = "Kabab"; Unit = $unitPcs; Sale = 290; Purc = 190; MRP = 320 },

        # Curries
        @{ Name = "Paneer Butter Masala"; Group = "Curries"; Unit = $unitPcs; Sale = 240; Purc = 150; MRP = 260 },
        @{ Name = "Dal Makhani"; Group = "Curries"; Unit = $unitPcs; Sale = 190; Purc = 110; MRP = 210 },
        @{ Name = "Chicken Curry Gravy"; Group = "Curries"; Unit = $unitPcs; Sale = 260; Purc = 170; MRP = 290 },
        @{ Name = "Butter Chicken"; Group = "Curries"; Unit = $unitPcs; Sale = 320; Purc = 210; MRP = 350 },

        # Rotis & Breads
        @{ Name = "Butter Roti"; Group = "Roti"; Unit = $unitPcs; Sale = 25; Purc = 10; MRP = 25 },
        @{ Name = "Plain Roti"; Group = "Roti"; Unit = $unitPcs; Sale = 15; Purc = 6; MRP = 15 },
        @{ Name = "Butter Naan"; Group = "Roti"; Unit = $unitPcs; Sale = 45; Purc = 20; MRP = 50 },
        @{ Name = "Garlic Naan"; Group = "Roti"; Unit = $unitPcs; Sale = 55; Purc = 25; MRP = 60 },

        # Chinese
        @{ Name = "Chowmin"; Group = "Chinese"; Unit = $unitPcs; Sale = 250; Purc = 250; MRP = 280 },
        @{ Name = "Veg Hakka Noodles"; Group = "Chinese"; Unit = $unitPcs; Sale = 180; Purc = 110; MRP = 200 },
        @{ Name = "Chicken Noodles"; Group = "Chinese"; Unit = $unitPcs; Sale = 220; Purc = 140; MRP = 240 },
        @{ Name = "Veg Manchurian"; Group = "Chinese"; Unit = $unitPcs; Sale = 200; Purc = 120; MRP = 220 },
        @{ Name = "Chilli Chicken"; Group = "Chinese"; Unit = $unitPcs; Sale = 280; Purc = 180; MRP = 310 },

        # Pizza & Snacks
        @{ Name = "Veg Pizza"; Group = "Pizza"; Unit = $unitPcs; Sale = 180; Purc = 100; MRP = 200 },
        @{ Name = "Cheese Margherita Pizza"; Group = "Pizza"; Unit = $unitPcs; Sale = 220; Purc = 130; MRP = 240 },
        @{ Name = "Chicken Pizza"; Group = "Pizza"; Unit = $unitPcs; Sale = 280; Purc = 170; MRP = 310 },
        @{ Name = "French Fries"; Group = "Snacks"; Unit = $unitPcs; Sale = 110; Purc = 50; MRP = 120 },
        @{ Name = "Veg Burger"; Group = "Snacks"; Unit = $unitPcs; Sale = 90; Purc = 45; MRP = 100 },
        @{ Name = "Chicken Burger"; Group = "Snacks"; Unit = $unitPcs; Sale = 140; Purc = 80; MRP = 160 },

        # Drinks & Beverages
        @{ Name = "Pepsi"; Group = "Drinks"; Unit = $unitPcs; Sale = 15; Purc = 15; MRP = 15 },
        @{ Name = "Pepsi Cold Drink (300ml)"; Group = "Drinks"; Unit = $unitPcs; Sale = 40; Purc = 25; MRP = 40 },
        @{ Name = "Pepsi Cold Drink (750ml)"; Group = "Drinks"; Unit = $unitPcs; Sale = 80; Purc = 50; MRP = 80 },
        @{ Name = "Lemon Soda"; Group = "Drinks"; Unit = $unitPcs; Sale = 50; Purc = 20; MRP = 50 },
        @{ Name = "Masala Chai"; Group = "Drinks"; Unit = $unitPcs; Sale = 20; Purc = 8; MRP = 20 },
        @{ Name = "Cold Coffee"; Group = "Drinks"; Unit = $unitPcs; Sale = 90; Purc = 40; MRP = 100 },
        @{ Name = "Mineral Water (1L)"; Group = "Drinks"; Unit = $unitPcs; Sale = 20; Purc = 12; MRP = 20 },

        # Ice Cream & Desserts
        @{ Name = "Ice Cream"; Group = "Ice Cream"; Unit = $unitPcs; Sale = 15; Purc = 12; MRP = 15 },
        @{ Name = "Vanilla Ice Cream (Single Scoop)"; Group = "Ice Cream"; Unit = $unitPcs; Sale = 30; Purc = 15; MRP = 30 },
        @{ Name = "Vanilla Ice Cream (Medium)"; Group = "Ice Cream"; Unit = $unitPcs; Sale = 50; Purc = 25; MRP = 50 },
        @{ Name = "Vanilla Ice Cream (Double Scoop)"; Group = "Ice Cream"; Unit = $unitPcs; Sale = 80; Purc = 40; MRP = 80 },
        @{ Name = "Chocolate Sundae Ice Cream"; Group = "Ice Cream"; Unit = $unitPcs; Sale = 70; Purc = 35; MRP = 80 },
        @{ Name = "Gulab Jamun (2 Pcs)"; Group = "Desserts"; Unit = $unitPcs; Sale = 60; Purc = 25; MRP = 70 }
    )

    # Refresh Next Code for Master1 to ensure no gaps or collisions
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = "SELECT MAX(Code) FROM [Master1]"
    $currentMax = [int]$cmd.ExecuteScalar()
    if ($currentMax -ge $nextCode) { $nextCode = $currentMax + 1 }

    Write-Host "`nSyncing Menu Items into BUSY..." -ForegroundColor Cyan
    $insertedCount = 0
    $updatedCount = 0

    foreach ($it in $items) {
        $iName = $it.Name
        $parentGrpCode = $groupMap[$it.Group]
        if (-not $parentGrpCode) { $parentGrpCode = 401 } # Fallback General

        $uCode = $it.Unit
        $salePrice = [double]$it.Sale
        $purcPrice = [double]$it.Purc
        $mrp = [double]$it.MRP

        # Check if item exists in Master1 (Access SQL is case-insensitive)
        $cmd = $conn.CreateCommand()
        $safeName = $iName.Replace("'", "''")
        $cmd.CommandText = "SELECT Code FROM [Master1] WHERE MasterType=6 AND Name = '$safeName'"
        $existingItemCode = $cmd.ExecuteScalar()

        if ($existingItemCode) {
            # Update item price & group in Master1
            $cmd = $conn.CreateCommand()
            $cmd.CommandText = "UPDATE [Master1] SET ParentGrp=$parentGrpCode, D2=$salePrice, D3=$purcPrice, D4=$mrp, ModifiedBy='RMS', ModificationTime=Now() WHERE Code=$existingItemCode"
            $cmd.ExecuteNonQuery() | Out-Null

            # Update Help1 ParentGroup
            $cmd = $conn.CreateCommand()
            $cmd.CommandText = "UPDATE [Help1] SET ParentGroup=$parentGrpCode WHERE Code=$existingItemCode AND MasterType=6"
            $cmd.ExecuteNonQuery() | Out-Null

            Write-Host "  = Updated Item: $iName (Code: $existingItemCode, Group: $($it.Group), Price: $salePrice)" -ForegroundColor Gray
            $updatedCount++
        } else {
            $curCode = $nextCode
            $nextCode++

            # Insert into Master1
            $cmd = $conn.CreateCommand()
            $cmd.CommandText = "INSERT INTO [Master1] (Code, MasterType, Name, PrintName, ParentGrp, CM1, CM2, CM3, CM4, CM8, D1, D2, D3, D4, CreatedBy, CreationTime, ModifiedBy, ModificationTime) VALUES ($curCode, 6, '$safeName', '$safeName', $parentGrpCode, $uCode, $uCode, 4, 5, 403, 0, $salePrice, $purcPrice, $mrp, 'RMS', Now(), 'RMS', Now())"
            $cmd.ExecuteNonQuery() | Out-Null

            # Insert into Help1
            $cmd = $conn.CreateCommand()
            $cmd.CommandText = "INSERT INTO [Help1] (RecType, NameAlias, Code, MasterType, NameOrAlias, ParentGroup, Status) VALUES (1, '$safeName', $curCode, 6, 1, $parentGrpCode, 1)"
            $cmd.ExecuteNonQuery() | Out-Null

            Write-Host "  + Inserted Item: $iName (Code: $curCode, Group: $($it.Group), Price: ₹$salePrice)" -ForegroundColor Green
            $insertedCount++
        }
    }

    Write-Host ""
    Write-Host "==========================================================" -ForegroundColor Green
    Write-Host "   SYNC COMPLETE!" -ForegroundColor Green
    Write-Host "   - Items Inserted : $insertedCount" -ForegroundColor Green
    Write-Host "   - Items Updated  : $updatedCount" -ForegroundColor Green
    Write-Host "   All restaurant data is now saved in BUSY 21!" -ForegroundColor Green
    Write-Host "==========================================================" -ForegroundColor Green

} finally {
    $conn.Close()
}
