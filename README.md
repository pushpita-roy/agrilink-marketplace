# AgriLink Marketplace

AgriLink is a React marketplace for hyperlocal produce with an Express API, MySQL storage, and Socket.IO for live updates and chat.

## Run locally

1. Install Node.js 22 or newer and MySQL 8 / MariaDB 10.4 or newer.
2. Create a local `.env` from `.env.example` and set the database details and a `JWT_SECRET` of at least 32 characters.
3. Import `agrilink_database_schema.sql` into the configured database.
4. In `backend/`, run `npm ci` and `npm start`.
5. In `frontend/`, run `npm ci` and `npm run dev`.

## Deploy to Railway

The root `Dockerfile` builds the frontend and runs it with the API in one service. The service also supports Socket.IO on the same HTTPS domain. The database initializer applies the baseline schema to a new MySQL database once, then skips it on later starts.

1. Sign in to [Railway](https://railway.com), create a project, and deploy the GitHub repository `pushpita-roy/agrilink-marketplace` from its root. Railway detects the root `Dockerfile`.
2. Add a MySQL service to the same Railway project. If the service is named `MySQL`, set these variables on the AgriLink service using Railway's service-reference syntax:

   ```text
   DB_HOST=${{MySQL.MYSQLHOST}}
   DB_PORT=${{MySQL.MYSQLPORT}}
   DB_USER=${{MySQL.MYSQLUSER}}
   DB_PASSWORD=${{MySQL.MYSQLPASSWORD}}
   DB_NAME=${{MySQL.MYSQLDATABASE}}
   ```

3. Add the remaining AgriLink service variables:

   ```text
   NODE_ENV=production
   JWT_SECRET=<a unique random secret of at least 32 characters>
   CLIENT_ORIGINS=https://${{RAILWAY_PUBLIC_DOMAIN}}
   PUBLIC_API_URL=https://${{RAILWAY_PUBLIC_DOMAIN}}
   UPLOADS_DIR=/data/uploads
   PRIVATE_UPLOADS_DIR=/data/private_uploads
   ```

   Do not set `VITE_API_URL` or `VITE_SOCKET_URL` for this single-domain deployment; the frontend uses same-origin `/api` and Socket.IO URLs in production.

4. Attach a persistent Railway volume to the AgriLink service at `/data`. This preserves public product/profile images and private chat attachments across deployments. The app copies its bundled sample product images into the volume on first start.
5. Generate a Railway public domain and set the health-check path to `/healthz`. The `CLIENT_ORIGINS` and `PUBLIC_API_URL` values above use Railway's public-domain variable.
6. Deploy. The container waits for MySQL, initializes the schema on a new database, and then starts the web app.

Weather uses Open-Meteo without a key. `OPENWEATHER_API_KEY` and `WEATHERAPI_KEY` are optional fallback integrations; configure replacement keys as service variables if needed. Never commit real `.env` files, API keys, or the local login-credentials file.

The Railway free/trial tiers have limited storage and may sleep when idle. Always-on service time, persistent volumes, and usage beyond included credits may require a paid plan. Check Railway's current [pricing](https://docs.railway.com/pricing) before upgrading.
