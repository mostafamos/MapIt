import { createServer } from "node:http";
import { once } from "node:events";
import { Readable } from "node:stream";

const source = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer";

export async function startImageryRelay() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const path = url.pathname.replace(/\/$/, "");
    response.setHeader("Access-Control-Allow-Origin", "*");
    if (request.method !== "GET" || !/^\/MapServer(?:\/tile\/\d+\/\d+\/\d+)?$/.test(path)) {
      response.writeHead(404).end();
      return;
    }
    try {
      const suffix = path.slice("/MapServer".length);
      const upstream = await fetch(source + suffix + (suffix === "" ? "?f=json" : ""), {
        signal: AbortSignal.timeout(14_000),
      });
      response.setHeader("Content-Type", upstream.headers.get("content-type") ?? "application/octet-stream");
      for (const header of ["cache-control", "etag", "last-modified", "expires"]) {
        const value = upstream.headers.get(header);
        if (value) response.setHeader(header, value);
      }
      response.writeHead(upstream.status);
      if (upstream.body) Readable.fromWeb(upstream.body).on("error", () => response.destroy()).pipe(response);
      else response.end();
    } catch {
      response.writeHead(502).end();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  server.unref();
  return `http://127.0.0.1:${server.address().port}/MapServer`;
}
