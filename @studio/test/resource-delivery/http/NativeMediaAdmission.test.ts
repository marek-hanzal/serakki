import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { invokeServerRouteTestFn } from "~test/application-backend/serverfn/mockStartServerFunctions";
import { Route } from "~studio/@routes/api/media/studio";

const state = vi.hoisted(() => ({
	readLocalFn: vi.fn(),
}));
vi.mock("~studio/application-backend/fx/readLocalBackendFx", async () => ({
	readLocalBackendFx: (await import("effect")).Effect.sync(() => state.readLocalFn()),
}));

it("admits native Studio media without a product client header", async () => {
	const isActiveFn = vi.fn(() => false);
	const readResourceLocationFx = vi.fn(() => Effect.succeed(null));
	// The installed local capability represents prior listener launch-grant admission.
	state.readLocalFn.mockReturnValue({
		clients: {
			isActiveFn,
		},
		runPromiseFn: Effect.runPromise,
		projectBackend: {
			ownership: {
				type: "ready",
				repository: {
					readResourceLocationFx,
				},
			},
		},
	});
	const request = new Request(
		`http://localhost/api/media/studio?${new URLSearchParams({
			projectId: JSON.stringify("project"),
			resourceUid: JSON.stringify(6001),
			version: "1",
		})}`,
	);
	expect(request.headers.has("x-serakki-client")).toBe(false);
	const response = await invokeServerRouteTestFn(Route, request);
	expect(response.status).toBe(404);
	expect(readResourceLocationFx).toHaveBeenCalledExactlyOnceWith({
		projectId: "project",
		resourceUid: 6001,
		version: "1",
	});
	expect(isActiveFn).not.toHaveBeenCalled();
});
