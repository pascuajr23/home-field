# Docker Field

A self-hosted homepage that discovers every Docker container, including stopped ones. Running containers with a published port get a link automatically. Add a `homepage.href` label to link an app through a reverse proxy or custom domain.

## Deploy with Docker Compose

### 1. Publish the image

The GitHub Actions workflow runs tests, builds the Docker image, and publishes it to GitHub Container Registry (GHCR) when code is pushed to GitHub. Wait for the **Publish Docker image** workflow to finish successfully before deploying.

- Pushes to the default branch publish `ghcr.io/pascuajr23/home-field:latest`.
- Git tags publish an image with the same tag.
- Each build also publishes an image tagged with its commit SHA.
- Pull requests run tests and build the image without publishing it.

The workflow needs the repository's Actions feature enabled. It grants `GITHUB_TOKEN` the `packages: write` permission to publish the package.

GHCR packages are private by default in some cases. To pull without logging in, open the package's settings on GitHub and change its visibility to **Public**. Otherwise, sign in on the server with a GitHub personal access token that has `read:packages`:

```sh
docker login ghcr.io --username YOUR_GITHUB_USERNAME
```

Docker prompts for the token; do not put it directly in a shell command or commit it to a file.

### 2. Prepare the server

Install Docker Engine and the Docker Compose plugin on the Linux server. From your local repository checkout, copy the Compose file to the server:

```sh
# Run these commands on your computer, from the repository directory.
ssh YOUR_USER@YOUR_SERVER 'mkdir -p ~/docker-field'
scp compose.yaml YOUR_USER@YOUR_SERVER:~/docker-field/
ssh YOUR_USER@YOUR_SERVER
cd ~/docker-field
```

The Compose file is already configured to pull `ghcr.io/pascuajr23/home-field:latest`. It does not build the image on the server.

### 3. Grant access to the Docker socket

The app runs as an unprivileged user and needs the numeric group ID of the host's Docker socket. Create `.env` with that ID:

```sh
printf 'DOCKER_GID=%s\n' "$(stat -c '%g' /var/run/docker.sock)" > .env
```

This stores the host socket's group ID for Compose; it may not be `999`. If `.env` already exists, update its `DOCKER_GID` value without overwriting other settings. `.env` is ignored by Git. Compose adds this group to the container when it is recreated. Do not make the socket world-writable; although the app only sends a read-only Docker API request, access to the Docker socket is highly privileged.

### 4. Start the app

```sh
docker compose pull
docker compose up -d
docker compose ps
docker compose logs -f docker-field
```

By default, the app is available at `http://localhost:3000` on the server only. Press `Ctrl+C` to stop following logs; the app continues running.

The default port binding in `compose.yaml` is loopback-only:

```yaml
ports:
  - "127.0.0.1:3000:3000"
```

Keep this binding if an authenticated reverse proxy on the same host will provide remote access. To expose the app directly over a private network such as Tailscale, bind to the server's private interface address and choose a host port, for example:

```yaml
ports:
  - "YOUR_SERVER_TAILSCALE_IP:1273:3000"
```

Replace `YOUR_SERVER_TAILSCALE_IP` with the address assigned to that server. Then access `http://YOUR_SERVER_TAILSCALE_IP:1273`. Avoid binding this Docker-socket-enabled dashboard to a public interface without an authenticated proxy and appropriate firewall rules.

### Update to a newer image

After the GitHub Actions workflow has published the new image, run this in the deployment directory:

```sh
docker compose pull
docker compose up -d
```

Compose is configured with `pull_policy: always`, so `docker compose up -d` also checks for the latest image.

### Troubleshooting Docker socket permissions

If logs show `connect EACCES /var/run/docker.sock`, check the socket's group ID:

```sh
stat -c '%A %u:%g %n' /var/run/docker.sock
```

Update `DOCKER_GID` in `.env` to the group ID shown after the colon, then recreate the container so the new supplementary group takes effect:

```sh
docker compose up -d --force-recreate
```

If it still fails, compare the container's groups and mounted socket:

```sh
docker compose exec docker-field sh -c 'id; ls -ln /var/run/docker.sock'
```

## Container labels

These optional labels customize discovery:

```yaml
services:
  my-app:
    labels:
      homepage.name: "My app"
      homepage.group: "Media"
      homepage.href: "https://media.example.com"
      homepage.hide: "true"
```

By default, containers from every Compose project appear together in one `Containers` group. Add `homepage.group` only when you want to intentionally split containers into custom groups. Without labels, the dashboard uses each container's name. The first published port is used for an automatically generated link. Containers without a published port remain visible but have no link.

Containers are checked every 10 seconds while the page is visible. Search filters the discovered list locally. Theme choice is saved in this browser.

## Docker socket access

The app only issues a read-only `GET /containers/json?all=1` request and does not provide container controls. However, the mounted Docker socket itself is highly privileged: a compromised process with access to it may control the Docker host. Keep this dashboard on a trusted network, retain the loopback-only port binding unless protected by an authenticated proxy, and review the socket access before deployment. The `:ro` mount does not make Docker API access read-only.

## Development

Requires Node.js 20 or newer. `npm start` starts the dashboard; `npm test` runs the focused discovery tests. Set `DOCKER_SOCKET` to a Docker-compatible Unix socket path if needed.

The interface self-hosts Cormorant Garamond and Roboto Mono. Their SIL Open Font License notices are included in `public/fonts/`.
