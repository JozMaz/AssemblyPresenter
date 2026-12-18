import { serverBase } from "./discovery.js";

const validLink = (link) =>
  !!link &&
  typeof link.serverId === "string" &&
  typeof link.address === "string" &&
  Number.isInteger(link.port) &&
  typeof link.token === "string" &&
  link.token.length > 0;

export function createPodiumLink({ load, save, device, discover, probe, requestPairing }) {
  let pairing = null;

  const target = (link) => ({
    base: serverBase(link),
    token: link.token,
    serverName: link.serverName ?? "",
  });

  async function stored() {
    try {
      const link = await load();
      return validLink(link) ? link : null;
    } catch {
      return null;
    }
  }

  return {
    async status() {
      const link = await stored();
      return { paired: link !== null, serverName: link?.serverName ?? "" };
    },

    find: () => discover(),

    async pair(where) {
      pairing?.abort();
      const controller = new AbortController();
      pairing = controller;
      try {
        const hello = await probe(where);
        if (controller.signal.aborted) return { ok: false, error: "cancelled" };
        if (!hello) return { ok: false, error: "unreachable" };
        const result = await requestPairing(where, device, { signal: controller.signal });
        if (!result.ok) return result;
        const link = {
          serverId: typeof result.serverId === "string" ? result.serverId : hello.id,
          serverName: result.name || hello.name,
          address: where.address,
          port: where.port,
          token: result.token,
        };
        await save(link);
        return { ok: true, serverName: link.serverName };
      } finally {
        if (pairing === controller) pairing = null;
      }
    },

    cancelPairing() {
      pairing?.abort();
    },

    async resolve() {
      const link = await stored();
      if (!link) return null;
      const hello = await probe(link);
      if (hello?.id === link.serverId) return target(link);
      const found = await discover();
      const match = found.find((entry) => entry.id === link.serverId);
      if (!match) return null;
      const moved = {
        ...link,
        address: match.address,
        port: match.port,
        serverName: match.name || link.serverName,
      };
      await save(moved);
      return target(moved);
    },

    async forget() {
      pairing?.abort();
      await save(null);
    },
  };
}
