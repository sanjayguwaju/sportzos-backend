# SportzOS Deployment Workflow (GitHub Actions → VPS)

Both `sportzos-backend` and `sportzos-frontend` deploy automatically to the VPS (`72.60.200.109`) on every push to `main` using **GitHub Actions + `rsync` over SSH + Docker Compose + Caddy**.

## How the Mechanism Works

1. **Git Push Trigger**
   - Pushing to `main` triggers `.github/workflows/deploy.yml` on an `ubuntu-latest` GitHub Actions runner.
2. **SSH Authentication**
   - The workflow reads `VPS_SSH_KEY`, `VPS_HOST` (`72.60.200.109`), and `VPS_USER` (`developer`) from GitHub Repository Secrets and writes `~/.ssh/deploy_key` (`chmod 600`).
3. **Incremental Code Sync (`rsync` over SSH)**
   - `rsync -az --delete` syncs updated source files to:
     - Backend: `/opt/shared/projects/sportzos-backend/`
     - Frontend: `/opt/shared/projects/sportzos-frontend/`
   - The following paths are **excluded** so server state and secrets are never overwritten:
     - `.env`
     - `docker-compose.yml`
     - `.git`
     - `node_modules`
     - `dist`
4. **On-Server Build & Restart**
   - The runner executes `docker compose up -d --build` over SSH in the target project folder on the VPS.
   - Docker rebuilds the image (`tsc` for backend; `vite build` + Nginx for frontend) and recreates the container on the shared `tecobit-network` alongside `sportzos-mongo` and `sportzos-redis`.
5. **HTTPS Reverse Proxy (Caddy)**
   - `tecobit-caddy` (`/opt/shared/infrastructure/caddy/Caddyfile`) routes:
     - `https://sportzos.tecobit.com.np` → `sportzos-frontend:3000`
     - `https://sportzos-api.tecobit.com.np` → `sportzos-backend:8081`

## Required GitHub Repository Secrets

Set under **Settings → Secrets and variables → Actions** in both `sportzos-backend` and `sportzos-frontend`:

| Secret | Description |
| :--- | :--- |
| `VPS_HOST` | `72.60.200.109` |
| `VPS_USER` | `developer` |
| `VPS_SSH_KEY` | Private key matching `~/.ssh/authorized_keys` on the VPS |

## Useful VPS Operations

```bash
# Check running SportzOS containers
docker ps --filter label=com.docker.compose.project=sportzos

# View backend logs
docker logs -f sportzos-backend

# Seed initial demo data
docker exec sportzos-backend node dist/utils/seed.js

# Reload Caddy after Caddyfile edits
docker exec tecobit-caddy caddy reload --config /etc/caddy/Caddyfile
```
