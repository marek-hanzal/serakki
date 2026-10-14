import { Effect } from "effect";
import { Hono } from "hono";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ResourceApi, type ResourceApiEnvironment } from "~/resource-delivery/http/ResourceApi";
import { createProjectTestHarness } from "~test/project-authoring/filesystem/support/createProjectTestHarness";
import type { FilesystemGameDirectoryCatalog } from "~/game-catalog/filesystem/fx/createFilesystemGameDirectoryCatalogFx";

let root = "";
beforeEach(async () => {
	root = await realpath(await mkdtemp(join(tmpdir(), "serakki-resource-http-")));
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

const unavailableGames: FilesystemGameDirectoryCatalog = {
	listFx: Effect.succeed([]),
	readFx: () => Effect.succeed([]),
	importFx: () => Effect.fail(new Error("Unavailable")),
	removeFx: () => Effect.void,
	releaseResourcesFx: () => Effect.void,
	releaseConsumerFx: () => Effect.void,
	closeFx: Effect.void,
	readResourceFn: () => undefined,
};

it("serves exact project and resource identities, invalidates stale versions and uses the shared HTTP media response for music", async () => {
	const harness = await createProjectTestHarness("serakki-resource-http-project-");
	try {
		const repository = await harness.openRepository();
		const projectId = "project:\ud800";
		const resourceUid = "music:\udc00";
		const file = join(root, "theme.ogg");
		await writeFile(file, "abcdef");
		let version = "v1";
		const readResourceLocationFx = vi.fn(
			({
				projectId: project,
				resourceUid: uid,
			}: {
				projectId: string;
				resourceUid: string;
			}) =>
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
		const app = new Hono<ResourceApiEnvironment>()
			.use("*", async (context, next) => {
				context.set("runPromiseFn", Effect.runPromise);
				context.set("games", unavailableGames);
				context.set("editorProjects", {
					type: "ready",
					repository: {
						...repository,
						readResourceLocationFx,
					},
				});
				await next();
			})
			.route("/api", ResourceApi);
		const url = `http://localhost/api/media/editor?${new URLSearchParams({
			projectId: JSON.stringify(projectId),
			resourceUid: JSON.stringify(resourceUid),
			version,
		})}`;
		const response = await app.request(url, {
			headers: {
				Range: "bytes=2-3",
			},
		});
		expect(readResourceLocationFx).toHaveBeenLastCalledWith({
			projectId,
			resourceUid,
		});
		expect(response.status).toBe(206);
		expect(response.headers.get("Content-Type")).toBe("audio/ogg");
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
		expect(response.headers.get("Content-Range")).toBe("bytes 2-3/6");
		expect(await response.text()).toBe("cd");
		const head = await app.request(url, {
			method: "HEAD",
		});
		expect(head.headers.get("Content-Length")).toBe("6");
		expect(await head.text()).toBe("");
		version = "v2";
		expect((await app.request(url)).status).toBe(409);
		const unknown = new URL(url);
		unknown.searchParams.set("projectId", JSON.stringify("project:\ufffd"));
		expect((await app.request(unknown)).status).toBe(404);
	} finally {
		await harness.close();
	}
});
