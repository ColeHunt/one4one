# Deploying drinks.colehunt.com

Same droplet and same pattern as fll.colehunt.com and jungle.colehunt.com
(**204.48.21.189**): a Docker container behind nginx on the host, which terminates
HTTPS (Let's Encrypt via certbot). Every push to `master` deploys.

```
browser ──https/wss──▶ nginx (host, :443) ──▶ 127.0.0.1:8003 ──▶ container "one4one" (:8080)
                                                                  └─ /opt/one4one/data  (one4one.sqlite)
```

## How a deploy works

`.github/workflows/deploy.yml`, on every push to `master` (or **Run workflow** in the Actions tab):

1. **check**: `npm ci`, typecheck, the unit tests, and a build of the image.
2. **deploy**: SSHes in as `deploy`, then in `/opt/one4one` runs `git pull --ff-only`,
   `docker compose build --pull` and `docker compose up -d`, then waits for
   `http://127.0.0.1:8003/api/health`. If the app doesn't come up healthy, the job fails and
   prints the container logs.

Repository secrets: `DEPLOY_HOST` (204.48.21.189), `DEPLOY_USER` (`deploy`), `DEPLOY_SSH_KEY`
(the same key fll and jungle use). The droplet pulls this repo with its own read-only deploy
key (`/home/deploy/.ssh/github_one4one`, used through the `github-one4one` host alias in
`/home/deploy/.ssh/config`).

## What lives where on the droplet

| Path | What |
|---|---|
| `/opt/one4one` | git checkout (owned by `deploy`) |
| `/opt/one4one/data/` | `one4one.sqlite` and its WAL files; tables older than 48 h of inactivity are purged automatically |
| `/etc/nginx/sites-available/one4one` | from `deploy/nginx-one4one.conf`, plus certbot's 443 block |

There are no secrets: no `.env` file is needed. `ROOM_TTL_HOURS` is set in `docker-compose.yml`.

## Everyday tasks

```bash
ssh fll-droplet
cd /opt/one4one
docker compose logs -f --tail 100 one4one
docker compose restart one4one
```

**Roll back:** revert the bad commit on `master` and push, or on the droplet
`git -C /opt/one4one checkout <good-sha> && docker compose up -d --build` until `master` is fixed.

## First-time setup

1. DNS: an `A` record `drinks` → `204.48.21.189` (colehunt.com's DNS is at Wix).
2. As `deploy` on the droplet:
   ```bash
   ssh-keygen -t ed25519 -N '' -f ~/.ssh/github_one4one -C one4one-droplet
   cat >> ~/.ssh/config <<'CFG'
   Host github-one4one
     HostName github.com
     User git
     IdentityFile ~/.ssh/github_one4one
     IdentitiesOnly yes
   CFG
   cat ~/.ssh/github_one4one.pub   # add on GitHub: repo Settings → Deploy keys (read-only)
   sudo install -d -o deploy -g deploy /opt/one4one
   git clone github-one4one:ColeHunt/one4one.git /opt/one4one
   install -d -o 1000 -g 1000 /opt/one4one/data
   ```
3. As root: `cp /opt/one4one/deploy/nginx-one4one.conf /etc/nginx/sites-available/one4one`,
   `ln -s ../sites-available/one4one /etc/nginx/sites-enabled/`,
   `nginx -t && systemctl reload nginx`, then `certbot --nginx -d drinks.colehunt.com --redirect`.
4. As `deploy`: `cd /opt/one4one && docker compose up -d --build`
   (the first build takes a few minutes on the 1 GB droplet), then
   `curl -fsS http://127.0.0.1:8003/api/health`.
5. Set the three repository secrets on GitHub, then push or **Run workflow**.
