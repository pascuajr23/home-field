import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");
const assets = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/style.css", ["style.css", "text/css; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/assets/creers.png", ["assets/creers.png", "image/png"]],
  ["/assets/creer.png", ["assets/creer.png", "image/png"]],
  ["/fonts/cormorant-garamond.woff2", ["fonts/cormorant-garamond.woff2", "font/woff2"]],
  ["/fonts/roboto-mono.woff2", ["fonts/roboto-mono.woff2", "font/woff2"]],
]);

function isValidHref(value) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function mapContainers(containers) {
  return containers
    .filter((container) => container.Labels?.["homepage.hide"] !== "true")
    .map((container) => {
      const labels = container.Labels ?? {};
      const port = container.Ports?.find((item) => item.PublicPort);
      const explicitHref = labels["homepage.href"];

      return {
        id: container.Id,
        name: labels["homepage.name"] || container.Names?.[0]?.replace(/^\//, "") || container.Id.slice(0, 12),
        group: labels["homepage.group"] || "Containers",
        state: container.State || "unknown",
        status: container.Status || container.State || "Unknown",
        port: port?.PublicPort ?? null,
        hostIp: port?.IP || null,
        href: isValidHref(explicitHref) ? explicitHref : null,
        image: container.Image || "Unknown image",
      };
    })
    .sort(
      (a, b) =>
        a.group.localeCompare(b.group, undefined, { sensitivity: "base" }) ||
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
}

function sendJson(response, status, value) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  response.end(JSON.stringify(value));
}

function readContainers(socketPath) {
  return new Promise((resolve, reject) => {
    const request = http.request(
      { socketPath, path: "/containers/json?all=1", method: "GET", timeout: 5000 },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          body += chunk;
          if (body.length > 4_000_000) request.destroy(new Error("Docker response exceeded the size limit"));
        });
        response.on("end", () => {
          if (response.statusCode !== 200) {
            reject(new Error(`Docker Engine returned HTTP ${response.statusCode}`));
            return;
          }
          try {
            resolve(JSON.parse(body));
          } catch {
            reject(new Error("Docker Engine returned invalid JSON"));
          }
        });
      },
    );
    request.on("timeout", () => request.destroy(new Error("Docker Engine request timed out")));
    request.on("error", reject);
    request.end();
  });
}

function securityHeaders() {
  return {
    "content-security-policy": "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
  };
}

export function createServer({ dockerSocket = process.env.DOCKER_SOCKET || "/var/run/docker.sock" } = {}) {
  return http.createServer(async (request, response) => {
    Object.entries(securityHeaders()).forEach(([key, value]) => response.setHeader(key, value));
    const url = new URL(request.url || "/", "http://localhost");

    if (request.method !== "GET") {
      response.writeHead(405, { allow: "GET" });
      response.end();
      return;
    }

    if (url.pathname === "/healthz") {
      sendJson(response, 200, { ok: true });
      return;
    }

    if (url.pathname === "/api/containers") {
      try {
        const containers = await readContainers(dockerSocket);
        sendJson(response, 200, { containers: mapContainers(containers) });
      } catch (error) {
        console.error("Docker discovery failed:", error.message);
        sendJson(response, 503, { error: "Cannot read containers from Docker Engine. Check the Docker socket mount and permissions." });
      }
      return;
    }

    const asset = assets.get(url.pathname);
    if (!asset) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }

    try {
      const content = await fs.promises.readFile(path.join(root, asset[0]));
      response.writeHead(200, {
        "content-type": asset[1],
        "cache-control": "no-store",
        "content-length": content.length,
      });
      response.end(content);
    } catch (error) {
      console.error("Static asset read failed:", error.message);
      response.writeHead(500);
      response.end("Unable to serve this page");
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || "0.0.0.0";
  createServer().listen(port, host, () => {
    console.log(`Docker Field listening on ${host}:${port}`);
  });
}
