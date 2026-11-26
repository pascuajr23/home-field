# Docker Field

A self-hosted homepage that discovers every Docker container, including stopped ones. Running containers with a published port get a link automatically. Add a `homepage.href` label to link an app through a reverse proxy or custom domain.

## Run with Docker Compose

Set `image` in `compose.yaml` to the GHCR image published by this repository:
`ghcr.io/<owner>/<repository>:latest`. Then run:

```sh
docker compose pull
docker compose up -d
```

Open `http://localhost:3000`. The default port binding is loopback-only; put it behind your existing authenticated reverse proxy if you want to reach it remotely.

Pushes to the default GitHub branch automatically build and publish `latest` to GitHub Container Registry. Git tags publish matching image tags, and every build also publishes a commit-SHA tag. The first published image may need to be made public in the repository's package settings, or the server must authenticate to GHCR before pulling it.

On Linux, set `DOCKER_GID` to the group ID that owns the Docker socket, for example:

```sh
DOCKER_GID="$(stat -c '%g' /var/run/docker.sock)" docker compose up -d
```

Do not solve socket permission issues by making the socket world-writable.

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

Without labels, the dashboard uses the container name, then the Compose project name as its group. The first published port is used for an automatically generated link. Containers without a published port remain visible but have no link.

Containers are checked every 10 seconds while the page is visible. Search filters the discovered list locally. Theme choice is saved in this browser.

## Docker socket access

The app only issues a read-only `GET /containers/json?all=1` request and does not provide container controls. However, the mounted Docker socket itself is highly privileged: a compromised process with access to it may control the Docker host. Keep this dashboard on a trusted network, retain the loopback-only port binding unless protected by an authenticated proxy, and review the socket access before deployment. The `:ro` mount does not make Docker API access read-only.

## Development

Requires Node.js 20 or newer. `npm start` starts the dashboard; `npm test` runs the focused discovery tests. Set `DOCKER_SOCKET` to a Docker-compatible Unix socket path if needed.
