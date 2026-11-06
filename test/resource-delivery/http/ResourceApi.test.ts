import { Effect } from "effect";
import { mkdtemp, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { handleStudioMediaFn } from "~/resource-delivery/handler/handleStudioMediaFn";
import { handleGameMediaFn } from "~/resource-delivery/handler/handleGameMediaFn";
import { readProjectResourceVersionFn } from "~/project-authoring/fn/readProjectResourceVersionFn";
const backendState = vi.hoisted(() => ({
	readLocalFn: vi.fn(),
	runCloudFn: vi.fn(),
}));

vi.mock("~/application-backend/fx/readLocalBackendFx", async () => ({
	readLocalBackendFx: (await import("effect")).Effect.sync(() => backendState.readLocalFn()),
}));
vi.mock("~/application-backend/fx/createCloudHostFx", async () => ({
	createCloudHostFx: (await import("effect")).Effect.sync(() => backendState.runCloudFn()),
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

it("serves exact project and resource identities and rejects stale versions", async () => {
	const projectId = "project:\ud800";
	const resourceUid = "music:\udc00";
	const file = join(root, "theme.ogg");
	await writeFile(file, "abcdef");
	const metadata = await stat(file, {
		bigint: true,
	});
	const fileVersion = readProjectResourceVersionFn({
		size: Number(metadata.size),
		dev: metadata.dev,
		ino: metadata.ino,
		mtimeMs: metadata.mtime.getTime(),
		birthtimeMs: metadata.birthtime.getTime(),
	});
	let version = fileVersion;
	const readResourceLocationFx = vi.fn(
		({ projectId: project, resourceUid: uid }: { projectId: string; resourceUid: string }) =>
			Effect.succeed(
				project === projectId && uid === resourceUid
					? {
							root,
							path: file,
							type: "music" as const,
							version,
							fileVersion,
							size: 6,
						}
					: null,
			),
	);
	backendState.readLocalFn.mockReturnValue({
		runPromiseFn: Effect.runPromise,
		backend: {
			studioProjects: {
				type: "ready",
				repository: {
					readResourceLocationFx,
				},
			},
		},
	});
	const url = `http://localhost/api/media/studio?${new URLSearchParams({
		projectId: JSON.stringify(projectId),
		resourceUid: JSON.stringify(resourceUid),
		version,
	})}`;
	const response = await handleStudioMediaFn(new Request(url));
	expect(readResourceLocationFx).toHaveBeenLastCalledWith({
		projectId,
		resourceUid,
		version,
	});
	expect(response.status).toBe(200);
	expect(await response.text()).toBe("abcdef");
	// The repository location was admitted before autosave exchanged the disk entry.
	const replacement = join(root, "replacement.ogg");
	await writeFile(replacement, "uvwxyz");
	await rename(replacement, file);
	expect((await handleStudioMediaFn(new Request(url))).status).toBe(409);
	version = "v2";
	expect((await handleStudioMediaFn(new Request(url))).status).toBe(409);
	const unknown = new URL(url);
	unknown.searchParams.set("projectId", JSON.stringify("project:\ufffd"));
	expect((await handleStudioMediaFn(new Request(unknown))).status).toBe(404);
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
	expect(await response.text()).toBe("tree");
	readResourceFn.mockReturnValue(undefined);
	expect((await handleGameMediaFn(new Request(url))).status).toBe(404);
	expect(backendState.runCloudFn).not.toHaveBeenCalled();
});
