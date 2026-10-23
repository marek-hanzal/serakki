import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { invokeServerRouteTestFn } from "~test/application-backend/serverfn/mockStartServerFunctions";
import { Route } from "~/@routes/api/media/studio";

const state = vi.hoisted(() => ({
	readLocalFn: vi.fn(),
	runCloudFn: vi.fn(),
}));
vi.mock("~/application-backend/fx/readLocalBackendFx", async () => ({
	readLocalBackendFx: (await import("effect")).Effect.sync(() => state.readLocalFn()),
}));
vi.mock("~/application-backend/fx/createCloudHostFx", async () => ({
	createCloudHostFx: (await import("effect")).Effect.sync(() => state.runCloudFn()),
}));

it("admits native Studio media without a product client header or a cloud budget", async () => {
	const isActiveFn = vi.fn(() => false);
	const readResourceLocationFx = vi.fn(() => Effect.succeed(null));
	// The installed local capability represents prior listener launch-grant admission.
	state.readLocalFn.mockReturnValue({
		clients: {
			isActiveFn,
		},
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
	state.runCloudFn.mockImplementation(() => {
		throw new Error("Native media must not acquire cloud admission.");
	});
	const request = new Request(
		`http://localhost/api/media/studio?${new URLSearchParams({
			projectId: JSON.stringify("project"),
			resourceUid: JSON.stringify("music"),
			version: "1",
		})}`,
	);
	expect(request.headers.has("x-serakki-client")).toBe(false);
	const response = await invokeServerRouteTestFn(Route, request);
	expect(response.status).toBe(404);
	expect(readResourceLocationFx).toHaveBeenCalledExactlyOnceWith({
		projectId: "project",
		resourceUid: "music",
		version: "1",
	});
	expect(isActiveFn).not.toHaveBeenCalled();
	expect(state.runCloudFn).not.toHaveBeenCalled();
});
