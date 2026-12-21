const validLink = (link) =>
  !!link &&
  typeof link.serverId === "string" &&
  typeof link.address === "string" &&
  Number.isInteger(link.port) &&
  typeof link.token === "string" &&
  link.token.length > 0;

export function createPodiumLink({ load, save, device, discover, probe, requestPairing }) {
  let pairing = null;

  async function stored() {
    try {
      const link = await load();
      return validLink(link) ? link : null;
    } catch {
      return null;
    }
  }

  return {
    stored,

    find: () => discover(),

    async pair(where) {
      pairing?.abort();
      const controller = new AbortController();
      pairing = controller;
      try {
        const hello = await probe(where);
        if (controller.signal.aborted) return { ok: false, error: "cancelled" };
        if (!hello) return { ok: false, error: "unreachable" };
        const who = typeof device === "function" ? await device() : device;
        if (controller.signal.aborted) return { ok: false, error: "cancelled" };
        const result = await requestPairing(where, who, { signal: controller.signal });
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

    async locate(link) {
      const found = await discover();
      const match = found.find((entry) => entry.id === link.serverId);
      if (!match) return null;
      if (match.address === link.address && match.port === link.port) return link;
      return {
        ...link,
        address: match.address,
        port: match.port,
        serverName: match.name || link.serverName,
      };
    },

    keep: (moved) => save(moved),

    async forget() {
      pairing?.abort();
      await save(null);
    },
  };
}
