import * as NodeServices from "@effect/platform-node/NodeServices";
import { mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const netFetch = vi.hoisted(() => vi.fn());

vi.mock("electron", () => ({
	net: {
		fetch: netFetch,
	},
}));

import { createEditorResourceProtocolFx } from "~electron/main/createEditorResourceProtocolFx";
import { readProjectResourceUrlFn } from "~/project-authoring/fn/readProjectResourceUrlFn";
import { readProjectResourceVersionFn } from "~/project-authoring/filesystem/fn/readProjectResourceVersionFn";
import { createProjectTestHarness } from "~test/project-authoring/filesystem/support/createProjectTestHarness";

let root = "";
const locations = new Map<
	string,
	{
		root: string;
		path: string;
		type: "artwork" | "music";
		version: string;
		size: number;
	}
>();
let protocol: createEditorResourceProtocolFx.Output;
let nativeBodies: Array<ReadableStream<Uint8Array> | null> = [];

const registerFn = async (id: string, content: string, type: "artwork" | "music" = "artwork") => {
	const path = join(root, type, `${id}.${type === "music" ? "ogg" : "avif"}`);
	await writeFile(path, content);
	const info = await stat(path);
	const version = readProjectResourceVersionFn({
		size: info.size,
		mtimeMs: info.mtime.getTime(),
		birthtimeMs: info.birthtime.getTime(),
		dev: info.dev,
		ino: info.ino,
	});
	locations.set(id, {
		root,
		path,
		type,
		version,
		size: info.size,
	});
	return readProjectResourceUrlFn({
		projectId: "project",
		resourceUid: id,
		version,
	});
};

const requestFn = (url: string, init?: RequestInit) =>
	Effect.runPromise(protocol.handleRequestFx(new Request(url, init)));

beforeEach(async () => {
	root = await realpath(await mkdtemp(join(tmpdir(), "serakki-resource-protocol-")));
	await mkdir(join(root, "artwork"));
	await mkdir(join(root, "music"));
	netFetch.mockReset();
	nativeBodies = [];
	netFetch.mockImplementation(async (url: string, init?: RequestInit) => {
		const bytes = Uint8Array.from(await readFile(fileURLToPath(url)));
		const body =
			init?.method === "HEAD"
				? null
				: new ReadableStream<Uint8Array>({
						start(controller) {
							controller.enqueue(bytes);
							controller.close();
						},
					});
		nativeBodies.push(body);
		return new Response(body, {
			headers: {
				"Content-Length": String(bytes.byteLength),
			},
			status: 200,
		});
	});
	protocol = await Effect.runPromise(
		createEditorResourceProtocolFx({
			readResourceLocationFx: ({ projectId, resourceUid }) =>
				Effect.succeed(
					projectId === "project" ? (locations.get(resourceUid) ?? null) : null,
				),
			isTrustedUrlFn: (url) => url === "serakki://app" || url === "http://127.0.0.1:4040",
		}).pipe(Effect.provide(NodeServices.layer)),
	);
});

afterEach(async () => {
	locations.clear();
	await rm(root, {
		recursive: true,
		force: true,
	});
});

describe("Editor resource protocol", () => {
	it("streams only requested files without retaining their response bodies", async () => {
		const url = await registerFn("asset", "abcd");
		await registerFn("unused", "unused");
		expect(netFetch).not.toHaveBeenCalled();
		expect(
			(
				await requestFn(url, {
					method: "HEAD",
				})
			).status,
		).toBe(200);
		expect(netFetch).toHaveBeenCalledTimes(1);
		const response = await requestFn(url);
		expect(response.body).toBe(nativeBodies[1]);
		expect(nativeBodies[1]?.locked).toBe(false);
		expect(await response.text()).toBe("abcd");
		expect(netFetch).toHaveBeenCalledTimes(2);
		expect(await (await requestFn(url)).text()).toBe("abcd");
		expect(netFetch).toHaveBeenCalledTimes(3);
		expect(netFetch.mock.calls.every(([fileUrl]) => !String(fileUrl).includes("unused"))).toBe(
			true,
		);
	});

	it("invalidates replaced and removed identities while reading external file changes on demand", async () => {
		const oldUrl = await registerFn("asset", "abcd");
		await requestFn(oldUrl);
		const newUrl = await registerFn("asset", "new");
		expect((await requestFn(oldUrl)).status).toBe(409);
		expect(await (await requestFn(newUrl)).text()).toBe("new");
		await writeFile(join(root, "artwork", "asset.avif"), "external change");
		const external = await requestFn(newUrl);
		expect(await external.text()).toBe("external change");
		expect(external.headers.get("Content-Length")).toBe("15");
		locations.delete("asset");
		expect((await requestFn(newUrl)).status).toBe(404);
		expect(netFetch).toHaveBeenCalledTimes(3);
	});

	it("rejects unknown project and resource identities", async () => {
		const url = await registerFn("asset", "abcd");
		const unknownProject = new URL(url);
		unknownProject.searchParams.set("projectId", JSON.stringify("other"));
		expect((await requestFn(unknownProject.href)).status).toBe(404);
		const unknownResource = new URL(url);
		unknownResource.searchParams.set("resourceUid", JSON.stringify("../secret"));
		expect((await requestFn(unknownResource.href)).status).toBe(404);
		expect(netFetch).not.toHaveBeenCalled();
	});

	it("streams exact native project identities without collapsing unpaired UTF-16 surrogates", async () => {
		const harness = await createProjectTestHarness("serakki-resource-exact-identity-");
		try {
			const repository = await harness.openRepository();
			const readLocationFx = vi.fn(repository.readResourceLocationFx);
			protocol = await Effect.runPromise(
				createEditorResourceProtocolFx({
					readResourceLocationFx: readLocationFx,
					isTrustedUrlFn: () => true,
				}).pipe(Effect.provide(NodeServices.layer)),
			);
			for (const projectId of [
				"\ud800",
				"\udc00",
				"\ufffd",
			]) {
				const project = await harness.createProject(repository, projectId);
				const resource = project.resources.find(({ uid }) => uid === "hero");
				if (resource === undefined) throw new Error("Native image is missing.");
				const response = await requestFn(
					readProjectResourceUrlFn({
						projectId,
						resourceUid: resource.uid,
						version: resource.version,
					}),
				);
				expect(response.status).toBe(200);
				expect((await response.arrayBuffer()).byteLength).toBe(resource.size);
				expect(readLocationFx).toHaveBeenLastCalledWith({
					projectId,
					resourceUid: resource.uid,
				});
			}
		} finally {
			await harness.close();
		}
	});

	it("preserves exact resource identity and rejects malformed envelopes before lookup", async () => {
		await registerFn("asset", "abcd");
		const location = locations.get("asset");
		if (location === undefined) throw new Error("Resource location is missing.");
		const resourceUid = "resource:\udc00";
		const readLocationFx = vi.fn(
			({
				projectId,
				resourceUid: requestedUid,
			}: {
				projectId: string;
				resourceUid: string;
			}) =>
				Effect.succeed(
					projectId === "project" && requestedUid === resourceUid ? location : null,
				),
		);
		protocol = await Effect.runPromise(
			createEditorResourceProtocolFx({
				readResourceLocationFx: readLocationFx,
				isTrustedUrlFn: () => true,
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		const url = readProjectResourceUrlFn({
			projectId: "project",
			resourceUid,
			version: location.version,
		});
		expect(await (await requestFn(url)).text()).toBe("abcd");
		expect(readLocationFx).toHaveBeenCalledExactlyOnceWith({
			projectId: "project",
			resourceUid,
		});
		for (const value of [
			"broken",
			"null",
			"42",
			'""',
			"[]",
		]) {
			const malformed = new URL(url);
			malformed.searchParams.set("projectId", value);
			expect((await requestFn(malformed.href)).status).toBe(404);
		}
		expect(readLocationFx).toHaveBeenCalledTimes(1);
	});

	it("permits trusted renderer image fetches but rejects foreign origins and mutations", async () => {
		const url = await registerFn("asset", "abcd");
		const response = await requestFn(url, {
			headers: {
				Origin: "http://127.0.0.1:4040",
			},
		});
		expect(response.headers.get("Access-Control-Allow-Origin")).toBe("http://127.0.0.1:4040");
		expect(response.headers.get("Content-Type")).toBe("image/avif");
		expect(
			(
				await requestFn(url, {
					headers: {
						Origin: "https://foreign.test",
					},
				})
			).status,
		).toBe(403);
		expect(
			(
				await requestFn(url, {
					method: "POST",
				})
			).status,
		).toBe(405);
	});

	it("serves Music as Ogg audio and forwards media byte ranges", async () => {
		const url = await registerFn("theme", "abcdef", "music");
		netFetch.mockResolvedValueOnce(
			new Response("cd", {
				status: 200,
			}),
		);

		const response = await requestFn(url, {
			headers: {
				Range: "bytes=2-3",
			},
		});

		expect(response.status).toBe(206);
		expect(response.headers.get("Accept-Ranges")).toBe("bytes");
		expect(response.headers.get("Content-Length")).toBe("2");
		expect(response.headers.get("Content-Type")).toBe("audio/ogg");
		expect(response.headers.get("Content-Range")).toBe("bytes 2-3/6");
		expect(netFetch).toHaveBeenCalledWith(expect.any(String), {
			headers: {
				Range: "bytes=2-3",
			},
			method: "GET",
		});
	});
});
