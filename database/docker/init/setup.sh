#!/bin/bash
# ═══════════════════════════════════════════════════════════
# Automated Database Setup Script
# ═══════════════════════════════════════════════════════════

set -e

SERVER="sqlserver"
USER="sa"
PASSWORD="RestaurantMS@2024!"
SQLCMD="/opt/mssql-tools/bin/sqlcmd -S ${SERVER} -U ${USER} -P ${PASSWORD}"

echo ""
echo "═══════════════════════════════════════════════════"
echo "  Restaurant MS - Database Setup"
echo "═══════════════════════════════════════════════════"
echo ""

# Wait for SQL Server to be fully ready
echo "⏳ Waiting for SQL Server to accept connections..."
until ${SQLCMD} -Q "SELECT 1" &> /dev/null
do
    echo "   Still waiting..."
    sleep 3
done
echo "✓ SQL Server is ready!"
echo ""

# Run scripts in order
run_script() {
    local file=$1
    local desc=$2
    echo "▶ Running: ${desc}"
    ${SQLCMD} -i "/sql-scripts/${file}" || {
        echo "✗ FAILED: ${desc}"
        exit 1
    }
    echo "✓ Success: ${desc}"
    echo ""
}

run_script "01_create_database.sql"   "Create Database"
run_script "02_create_tables.sql"     "Create Tables"
run_script "03_create_indexes.sql"    "Create Indexes"
run_script "04_create_procedures.sql" "Create Procedures"
run_script "05_create_views.sql"      "Create Views"
run_script "06_seed_data.sql"         "Seed Data"

echo "═══════════════════════════════════════════════════"
echo "  ✅ Database setup complete!"
echo "═══════════════════════════════════════════════════"
echo ""
echo "  Connection details:"
echo "  ├─ Host:     localhost (or your machine IP for LAN)"
echo "  ├─ Port:     1433"
echo "  ├─ Database: RestaurantMS"
echo "  ├─ Username: sa"
echo "  └─ Password: RestaurantMS@2024!"
echo ""
echo "  Default logins (all password: admin123):"
echo "  ├─ admin@restaurant.com"
echo "  ├─ accountant@restaurant.com"
echo "  ├─ kitchen@restaurant.com"
echo "  └─ waiter@restaurant.com"
echo ""