# Restaurant Management System

A full-stack restaurant management system with a React frontend, PHP API backend, Microsoft SQL Server database, and optional BUSY accounting integration middleware.

## Technology Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS
- **Backend:** PHP 8.2+, PDO SQLSRV, JWT authentication
- **Database:** Microsoft SQL Server 2022
- **Middleware:** Node.js service for BUSY accounting integration
- **Desktop support:** Electron configuration is included in the frontend

## Project Structure

```text
.
├── backend/                  PHP REST API
│   ├── public/               API entry point
│   ├── src/                  Application source code
│   ├── config/               Backend configuration
│   └── busy-middleware/      Optional BUSY integration service
├── database/                 SQL Server scripts and Docker setup
├── db_script/                Additional database scripts
├── frontend/                 React/Vite application
└── .gitignore
```

## Prerequisites

Install the following software before starting:

1. **PHP 8.2 or newer**
2. **Composer**
3. **Node.js 20 or newer** and npm
4. **Docker Desktop** (recommended for SQL Server), or a local SQL Server installation
5. **Microsoft ODBC Driver for SQL Server**
6. PHP extensions:
   - `pdo`
   - `pdo_sqlsrv`
   - `mbstring`
   - `openssl`
   - `curl`
   - `json`

Verify the main tools:

```powershell
php --version
composer --version
node --version
npm --version
docker --version
```

## 1. Clone the Repository

```powershell
git clone https://github.com/NSGSoftwares/Restaurant-Management-System-RMS.git
cd Restaurant-Management-System-RMS
```

## 2. Configure Environment Variables

Environment files are intentionally ignored by Git because they contain passwords, tokens, and encryption keys.

Create `backend\.env` locally. If your deployment package includes `backend\.env.example`, you can copy it first:

```powershell
Copy-Item backend\.env.example backend\.env
```

If the example file is not present, create `backend\.env` manually and configure at least:

```dotenv
APP_ENV=local
APP_DEBUG=true
APP_URL=http://localhost:8000
APP_TIMEZONE=Asia/Kolkata

DB_DRIVER=sqlsrv
DB_HOST=localhost
DB_PORT=1433
DB_DATABASE=RestaurantMS
DB_USERNAME=sa
DB_PASSWORD=change-this-password
DB_TRUST_CERT=true

JWT_SECRET=generate-a-long-random-secret
JWT_ALGORITHM=HS256
JWT_EXPIRE_HOURS=24

CORS_ALLOWED_ORIGINS=http://localhost:5173
```

Use the real values supplied for your environment. Never commit `.env` files or paste production secrets into source code.

## 3. Start SQL Server

Docker is the recommended development setup:

```powershell
cd database\docker
docker compose up -d
```

The database container exposes SQL Server on port `1433`. Check that it is healthy:

```powershell
docker compose ps
docker logs restaurant_sqlserver
```

The companion `db_init` service runs the database scripts automatically after SQL Server becomes ready. If initialization does not complete, inspect its logs:

```powershell
docker logs restaurant_db_init
```

The initialization scripts are executed in this order:

1. Create the database
2. Create tables
3. Create indexes
4. Create stored procedures
5. Create views
6. Seed initial data

For production, change all database passwords and review the SQL scripts before running them.

## 4. Install Backend Dependencies

From the repository root:

```powershell
cd backend
composer install
```

## 5. Start the Backend API

```powershell
cd backend
composer start
```

The API is available at:

```text
http://localhost:8000
```

The PHP development server serves the `backend/public` directory. Do not use the PHP development server as the production web server.

## 6. Configure and Start the Frontend

Open a second terminal at the repository root:

```powershell
cd frontend
npm install
```

Create `frontend\.env.local`:

```dotenv
VITE_API_URL=http://localhost:8000/api
VITE_PAYEE_NAME=Your Restaurant Name
VITE_PAYEE_VPA=your-upi-id@provider
```

Start the Vite development server:

```powershell
npm run dev
```

Open the URL printed by Vite, normally:

```text
http://localhost:5173
```

## 7. Optional BUSY Middleware

The middleware connects the application to BUSY accounting services and is not required for normal frontend/backend development.

Install its dependencies:

```powershell
cd backend\busy-middleware
npm install
```

Configure `backend\busy-middleware\.env` with the restaurant database, BUSY database/API, backend URL, and integration credentials. Keep this file local and do not commit it.

Start the middleware:

```powershell
npm start
```

For development with automatic restart:

```powershell
npm run dev
```

## 8. Useful Commands

### Frontend

```powershell
cd frontend
npm run dev       # Start development server
npm run build     # Type-check and create production build
npm run lint      # Run ESLint
npm run preview   # Preview the production build
```

### Backend

```powershell
cd backend
composer start   # Start the PHP API
composer test    # Run backend tests, when configured
```

### Database

```powershell
cd database\docker
docker compose ps
docker compose logs -f
docker compose down
```

To remove the SQL Server data volume as well, use this only when you intentionally want to reset the local database:

```powershell
docker compose down -v
```

## Default Development Access

Database seed scripts may create development users. Use the credentials documented by your team or deployment administrator, and change all default passwords immediately outside local development.

## Troubleshooting

### Database connection fails

1. Confirm that SQL Server is running: `docker compose ps`.
2. Confirm that port `1433` is available.
3. Check `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, and `DB_PASSWORD` in `backend\.env`.
4. Confirm that PHP has the `pdo_sqlsrv` extension enabled:

   ```powershell
   php -m | Select-String pdo_sqlsrv
   ```

### Frontend cannot reach the API

1. Confirm that the backend is running on port `8000`.
2. Confirm `VITE_API_URL=http://localhost:8000/api` in `frontend\.env.local`.
3. Restart Vite after changing an environment variable.
4. Check the browser console and backend logs for CORS or authentication errors.

### Dependencies are missing

Run the install command in the correct directory:

```powershell
cd backend; composer install
cd ..\frontend; npm install
cd ..\backend\busy-middleware; npm install
```

## Security Notes

- Do not commit `.env`, `.env.local`, database credential files, logs, `node_modules`, or `vendor`.
- Replace development passwords, JWT secrets, API keys, and encryption keys before deployment.
- Use HTTPS and a production-grade PHP web server in production.
- Restrict SQL Server and BUSY integration access to trusted networks.

## License

This project is released under the MIT License.
