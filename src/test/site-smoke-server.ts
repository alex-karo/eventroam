import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { cp } from "node:fs/promises";
import { createServer } from "node:net";
import { request } from "node:http";
import { setTimeout as delay } from "node:timers/promises";

export const apex = "https://eventroam.org";
export const festivals = "https://festivals.eventroam.org";
export const it = "https://it.eventroam.org";
export const statisticsOrigin = "https://stats.eventroam.org";
const crawler = "Twitterbot/1.0";

export function httpGet(
  port: number,
  origin: string,
  path: string,
  headers: Record<string, string> = {},
) {
  return new Promise<{
    status: number | undefined;
    body: string;
    contentType: string | undefined;
    cacheControl: string | undefined;
    vary: string | undefined;
    location: string | undefined;
  }>((resolve, reject) => {
    const req = request(
      {
        hostname: "127.0.0.1",
        port,
        path,
        headers: {
          host: new URL(origin).host,
          "user-agent": crawler,
          ...headers,
        },
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          body += String(chunk);
        });
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            body,
            contentType: res.headers["content-type"],
            cacheControl: res.headers["cache-control"],
            vary: res.headers.vary,
            location: res.headers.location,
          }),
        );
        res.on("error", reject);
      },
    );
    req.setTimeout(10_000, () =>
      req.destroy(new Error("HTTP smoke request timed out")),
    );
    req.on("error", reject);
    req.end();
  });
}

async function availablePort() {
  const listener = createServer();
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const address = listener.address();
  assert(address && typeof address !== "string");
  const port = address.port;
  await new Promise<void>((resolve, reject) =>
    listener.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

export type GetPage = (origin: string, path: string) => Promise<string>;

async function getPage(port: number, origin: string, path: string) {
  const response = await httpGet(port, origin, path);
  assert.equal(response.status, 200, `${origin}${path}: ${response.status}`);
  assert(!response.body.includes("PRIVATE_VALUE"));
  if (path === "/sitemap.xml") {
    assert.match(response.contentType ?? "", /application\/xml/);
  }
  if (path === "/robots.txt") {
    assert.match(response.contentType ?? "", /text\/plain/);
  }
  return response.body;
}

async function waitForServer(
  server: ChildProcess,
  get: GetPage,
  output: () => string,
) {
  const deadline = Date.now() + 60_000;
  while (true) {
    assert.equal(server.exitCode, null, output());
    assert.equal(server.signalCode, null, output());
    try {
      await get(apex, "/");
      return;
    } catch (error) {
      if (Date.now() >= deadline) {
        throw error;
      }
      await delay(200);
    }
  }
}

async function stopServer(server: ChildProcess) {
  if (server.exitCode !== null || server.signalCode !== null) {
    return;
  }
  const exited = once(server, "exit");
  server.kill("SIGTERM");
  await Promise.race([exited, delay(5_000, undefined, { ref: false })]);
  if (server.exitCode === null && server.signalCode === null) {
    server.kill("SIGKILL");
    await exited;
  }
}

export async function withSmokeServer(
  databasePath: string,
  checks: (port: number, get: GetPage) => Promise<void>,
) {
  const port = await availablePort();
  // The deployment also copies public assets into the standalone output.
  await cp("public", ".next/standalone/public", { recursive: true });
  await cp(".next/static", ".next/standalone/.next/static", {
    recursive: true,
  });
  const server = spawn(process.execPath, [".next/standalone/server.js"], {
    env: {
      ...process.env,
      DATABASE_PATH: databasePath,
      PUBLIC_APEX_ORIGIN: apex,
      PUBLIC_FESTIVALS_ORIGIN: festivals,
      PUBLIC_IT_ORIGIN: it,
      HOSTNAME: "127.0.0.1",
      PORT: String(port),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  server.stdout.on("data", (chunk) => {
    output += String(chunk);
  });
  server.stderr.on("data", (chunk) => {
    output += String(chunk);
  });
  const get: GetPage = (origin, path) => getPage(port, origin, path);
  try {
    await waitForServer(server, get, () => output);
    await checks(port, get);
  } catch (error) {
    console.error(output);
    throw error;
  } finally {
    await stopServer(server);
  }
}
