import { Effect } from "effect";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const netFetch = vi.hoisted(() => vi.fn());
vi.mock("electron", () => ({
	net: {
		fetch: netFetch,
	},
}));
import { createGameResourceProtocolFx } from "~electron/main/createGameResourceProtocolFx";

let root = "";
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-game-resource-"));
	netFetch.mockReset();
	await writeFile(join(root, "image.avif"), "abcdef");
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});
const resourceUid = "image:\udc00";
const url = `serakki://app/game/resource?${new URLSearchParams({
	sessionId: "session",
	resourceUid: JSON.stringify(resourceUid),
})}`;
const createProtocol = (resourcePath = join(root, "image.avif")) =>
	Effect.runPromise(
		createGameResourceProtocolFx({
			isTrustedUrlFn: (origin) => origin === "serakki://app",
			readResourceFn: (session, uid) =>
				session === "session" && uid === resourceUid
					? {
							root,
							path: resourcePath,
							type: "image",
						}
					: undefined,
		}),
	);

it("streams the admitted native path with exact resource identity and byte ranges", async () => {
	netFetch.mockResolvedValue(new Response("bc"));
	const protocol = await createProtocol();
	const response = await Effect.runPromise(
		protocol.handleRequestFx(
			new Request(url, {
				headers: {
					Origin: "serakki://app",
					Range: "bytes=1-2",
				},
			}),
		),
	);
	expect(response.status).toBe(206);
	expect(response.headers.get("Content-Range")).toBe("bytes 1-2/6");
	expect(response.headers.get("Content-Length")).toBe("2");
	expect(response.headers.get("Content-Type")).toBe("image/avif");
	expect(await response.text()).toBe("bc");
	expect(netFetch).toHaveBeenCalledWith(expect.stringMatching(/^file:/), {
		method: "GET",
		headers: {
			Range: "bytes=1-2",
		},
	});
});

it("serves HEAD without reading resource bytes", async () => {
	netFetch.mockResolvedValue(new Response(null));
	const protocol = await createProtocol();
	const response = await Effect.runPromise(
		protocol.handleRequestFx(
			new Request(url, {
				method: "HEAD",
			}),
		),
	);
	expect(response.headers.get("Content-Length")).toBe("6");
	expect(netFetch).toHaveBeenCalledWith(expect.any(String), {
		method: "HEAD",
	});
});

it("rejects unknown sessions, untrusted origins and paths outside the admitted root", async () => {
	const protocol = await createProtocol();
	expect(
		(
			await Effect.runPromise(
				protocol.handleRequestFx(
					new Request(url.replace("sessionId=session", "sessionId=unknown")),
				),
			)
		).status,
	).toBe(404);
	expect(
		(
			await Effect.runPromise(
				protocol.handleRequestFx(
					new Request(url, {
						headers: {
							Origin: "https://example.com",
						},
					}),
				),
			)
		).status,
	).toBe(403);
	const escaping = await createProtocol(join(root, "..", "outside.avif"));
	expect((await Effect.runPromise(escaping.handleRequestFx(new Request(url)))).status).toBe(404);
	expect(netFetch).not.toHaveBeenCalled();
});

it("rejects invalid media ranges before native fetch", async () => {
	const protocol = await createProtocol();
	const response = await Effect.runPromise(
		protocol.handleRequestFx(
			new Request(url, {
				headers: {
					Range: "bytes=99-100",
				},
			}),
		),
	);
	expect(response.status).toBe(416);
	expect(response.headers.get("Content-Range")).toBe("bytes */6");
	expect(netFetch).not.toHaveBeenCalled();
});
