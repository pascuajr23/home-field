import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createServer, mapContainers } from "../server.js";

test("groups Compose containers together by default and respects explicit groups", () => {
  const result = mapContainers([
    {
      Id: "abc123456789",
      Names: ["/zeta"],
      Image: "example/zeta:latest",
      State: "exited",
      Status: "Exited (0) 2 hours ago",
      Ports: [],
      Labels: { "com.docker.compose.project": "media" },
    },
    {
      Id: "ghi123456789",
      Names: ["/beta"],
      Image: "example/beta:latest",
      State: "running",
      Status: "Up 3 minutes",
      Ports: [],
      Labels: { "com.docker.compose.project": "tools" },
    },
    {
      Id: "def123456789",
      Names: ["/alpha"],
      Image: "example/alpha:latest",
      State: "running",
      Status: "Up 3 minutes",
      Ports: [{ IP: "0.0.0.0", PublicPort: 8080, PrivatePort: 80 }],
      Labels: { "homepage.name": "Alpha App", "homepage.group": "Media" },
    },
    {
      Id: "jkl123456789",
      Names: ["/hidden"],
      Labels: { "homepage.hide": "true" },
    },
  ]);

  assert.deepEqual(result.map(({ name, group, state, port, href }) => ({ name, group, state, port, href })), [
    { name: "beta", group: "Containers", state: "running", port: null, href: null },
    { name: "zeta", group: "Containers", state: "exited", port: null, href: null },
    { name: "Alpha App", group: "Media", state: "running", port: 8080, href: null },
  ]);
});

test("accepts only safe explicit HTTP(S) links", () => {
  const [httpLink, httpsLink, unsafe, defaultContainer] = mapContainers([
    { Id: "1", Names: ["/http"], Labels: { "homepage.href": "http://example.test" } },
    { Id: "2", Names: ["/https"], Labels: { "homepage.href": "https://example.test/app" } },
    { Id: "3", Names: ["/unsafe"], Labels: { "homepage.href": "javascript:alert(1)" } },
    { Id: "4", Names: ["/user-info"], Labels: { "homepage.href": "https://user:pass@example.test" } },
  ]);

  assert.equal(httpLink.href, "http://example.test");
  assert.equal(httpsLink.href, "https://example.test/app");
  assert.equal(unsafe.href, null);
  assert.equal(defaultContainer.href, null);
});

test("serves discovered containers by making a read-only Docker API request", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "docker-field-"));
  const socketPath = path.join(directory, "docker.sock");
  const dockerRequests = [];
  const docker = http.createServer((request, response) => {
    dockerRequests.push({ method: request.method, url: request.url });
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify([
      {
        Id: "container-123456",
        Names: ["/web"],
        Image: "example/web:latest",
        State: "running",
        Status: "Up 1 minute",
        Ports: [{ IP: "0.0.0.0", PublicPort: 8080, PrivatePort: 80 }],
        Labels: {},
      },
    ]));
  });
  const app = createServer({ dockerSocket: socketPath });

  try {
    await new Promise((resolve) => docker.listen(socketPath, resolve));
    app.listen(0, "127.0.0.1");
    await new Promise((resolve) => app.once("listening", resolve));
    const address = app.address();
    const page = await fetch(`http://127.0.0.1:${address.port}/`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    assert.match(await page.text(), /Everything<br>running <em>together\.<\/em>/);

    for (const [assetPath, contentType] of [
      ["/assets/creers.png", "image/png"],
      ["/assets/creer.png", "image/png"],
      ["/fonts/cormorant-garamond.woff2", "font/woff2"],
      ["/fonts/roboto-mono.woff2", "font/woff2"],
    ]) {
      const asset = await fetch(`http://127.0.0.1:${address.port}${assetPath}`);
      assert.equal(asset.status, 200);
      assert.equal(asset.headers.get("content-type"), contentType);
      assert.ok((await asset.arrayBuffer()).byteLength > 0);
    }

    const response = await fetch(`http://127.0.0.1:${address.port}/api/containers`);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      containers: [{
        id: "container-123456",
        name: "web",
        group: "Containers",
        state: "running",
        status: "Up 1 minute",
        port: 8080,
        hostIp: "0.0.0.0",
        href: null,
        image: "example/web:latest",
      }],
    });
    assert.deepEqual(dockerRequests, [{ method: "GET", url: "/containers/json?all=1" }]);

    const rejected = await fetch(`http://127.0.0.1:${address.port}/api/containers`, { method: "POST" });
    assert.equal(rejected.status, 405);
    assert.equal(dockerRequests.length, 1);
  } finally {
    await new Promise((resolve) => app.close(resolve));
    await new Promise((resolve) => docker.close(resolve));
    await fs.rm(directory, { recursive: true, force: true });
  }
});
