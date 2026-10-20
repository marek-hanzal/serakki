import { Effect } from "effect";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { handleEditorMediaFn } from "~/resource-delivery/handler/handleEditorMediaFn";
import { handleGameMediaFn } from "~/resource-delivery/handler/handleGameMediaFn";
const backendState = vi.hoisted(() => ({
	readLocalFn: vi.fn(),
	runCloudFn: vi.fn(),
}));

vi.mock("~/application-backend/fx/readLocalBackendFx", async () => ({
	readLocalBackendFx: (await import("effect")).Effect.sync(() => backendState.readLocalFn()),
}));
vi.mock("~/application-backend/runtime/cloudRuntime", () => ({
	cloudRuntime: {
		runPromise: backendState.runCloudFn,
	},
}));

let root = "";
beforeEach(async () => {
	root = await realpath(await mkdtemp(join(tmpdir(), "serakki-resource-http-")));
	backendState.readLocalFn.mockReturnValue(undefined);
	backendState.runCloudFn.mockImplementation(() => {
		throw new Error("Local resource delivery must not acquire the cloud backend.");
	});
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

it("serves exact project and resource identities, invalidates stale versions and uses the shared HTTP media response for music", async () => {
	const projectId = "project:\ud800";
	const resourceUid = "music:\udc00";
	const file = join(root, "theme.ogg");
	await writeFile(file, "abcdef");
	let version = "v1";
	const readResourceLocationFx = vi.fn(
		({ projectId: project, resourceUid: uid }: { projectId: string; resourceUid: string }) =>
			Effect.succeed(
				project === projectId && uid === resourceUid
					? {
							root,
							path: file,
							type: "music" as const,
							version,
							size: 6,
						}
					: null,
			),
	);
	backendState.readLocalFn.mockReturnValue({
		runPromiseFn: Effect.runPromise,
		backend: {
			editorProjects: {
				type: "ready",
				repository: {
					readResourceLocationFx,
				},
			},
		},
	});
	const url = `http://localhost/api/media/editor?${new URLSearchParams({
		projectId: JSON.stringify(projectId),
		resourceUid: JSON.stringify(resourceUid),
		version,
	})}`;
	const response = await handleEditorMediaFn(
		new Request(url, {
			headers: {
				Range: "bytes=2-3",
			},
		}),
	);
	expect(readResourceLocationFx).toHaveBeenLastCalledWith({
		projectId,
		resourceUid,
		version,
	});
	expect(response.status).toBe(206);
	expect(response.headers.get("Content-Type")).toBe("audio/ogg");
	expect(response.headers.get("Cache-Control")).toBe("no-store");
	expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
	expect(response.headers.get("Content-Range")).toBe("bytes 2-3/6");
	expect(await response.text()).toBe("cd");
	const head = await handleEditorMediaFn(
		new Request(url, {
			method: "HEAD",
		}),
	);
	expect(head.headers.get("Content-Length")).toBe("6");
	expect(await head.text()).toBe("");
	version = "v2";
	expect((await handleEditorMediaFn(new Request(url))).status).toBe(409);
	const unknown = new URL(url);
	unknown.searchParams.set("projectId", JSON.stringify("project:\ufffd"));
	expect((await handleEditorMediaFn(new Request(unknown))).status).toBe(404);
	expect(backendState.runCloudFn).not.toHaveBeenCalled();
});

it("resolves every Game media request against its current session grant and rejects retired grants", async () => {
	const file = join(root, "tree.avif");
	await writeFile(file, "tree");
	const sessionId = "game-session";
	const resourceUid = "artwork:\ud800";
	const readResourceFn = vi.fn((session: string, resource: string) =>
		session === sessionId && resource === resourceUid
			? {
					root,
					path: file,
					type: "artwork" as const,
				}
			: undefined,
	);
	backendState.readLocalFn.mockReturnValue({
		games: {
			readResourceFn,
		},
	});
	const url = new URL("http://localhost/api/media/game");
	url.search = new URLSearchParams({
		sessionId,
		resourceUid: JSON.stringify(resourceUid),
	}).toString();
	const response = await handleGameMediaFn(new Request(url));
	expect(readResourceFn).toHaveBeenLastCalledWith(sessionId, resourceUid);
	expect(response.status).toBe(200);
	expect(response.headers.get("Content-Type")).toBe("image/avif");
	expect(await response.text()).toBe("tree");
	readResourceFn.mockReturnValue(undefined);
	expect((await handleGameMediaFn(new Request(url))).status).toBe(404);
	expect(backendState.runCloudFn).not.toHaveBeenCalled();
});
