import "~test/application-backend/serverfn/mockStartServerFunctions";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { handleGameMediaFn } from "~/resource-delivery/handler/handleGameMediaFn";
import type { IdSchema } from "~/game-value/schema/IdSchema";
const backendState = vi.hoisted(() => ({
	readLocalFn: vi.fn(),
}));

vi.mock("~/application-backend/fx/readLocalBackendFx", async () => ({
	readLocalBackendFx: (await import("effect")).Effect.sync(() => backendState.readLocalFn()),
}));

let root = "";
beforeEach(async () => {
	root = await realpath(await mkdtemp(join(tmpdir(), "serakki-resource-http-")));
	backendState.readLocalFn.mockReturnValue(undefined);
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

it("resolves every Game media request against its current session grant and rejects retired grants", async () => {
	const file = join(root, "tree.avif");
	await writeFile(file, "tree");
	const sessionId = "game-session";
	const resourceUid = 6002;
	const readResourceFn = vi.fn((session: string, resource: IdSchema.Type) =>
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
});
