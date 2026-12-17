import { md5 } from "../../electron/dataLedger.js";

const reply = (status, body = "", headers = {}) =>
  new Response(status === 304 ? null : body, { status, headers });

export function createFakeCloud(files = {}) {
  const stored = new Map(Object.entries(files));
  const cloud = {
    stored,
    uploads: [],
    downloads: 0,
    offline: false,
    readStatus: 200,
    checksConditions: true,
    beforePut: null,
  };

  const matches = (key, headers) => {
    if (!cloud.checksConditions) return true;
    const body = stored.get(key);
    const wanted = headers["If-Match"];
    if (wanted) return body !== undefined && wanted === `"${md5(body)}"`;
    return headers["If-None-Match"] !== "*" || body === undefined;
  };

  cloud.request = async (url, { method = "GET", headers = {}, body } = {}) => {
    if (cloud.offline) throw new TypeError("fetch failed");
    const key = decodeURIComponent(new URL(url).pathname.slice(1));
    if (method === "GET") {
      cloud.downloads++;
      if (cloud.readStatus !== 200) return reply(cloud.readStatus, "broken");
      const raw = stored.get(key);
      if (raw === undefined) return reply(404);
      return reply(200, raw, { ETag: `W/"${md5(raw)}"` });
    }
    await cloud.beforePut?.();
    if (headers.Authorization !== "Bearer admin") return reply(403);
    if (!matches(key, headers)) return reply(412);
    stored.set(key, body);
    cloud.uploads.push(body);
    return reply(200);
  };

  return cloud;
}
