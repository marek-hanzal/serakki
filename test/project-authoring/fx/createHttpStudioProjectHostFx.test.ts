import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Effect, Exit, Scope } from "effect";
import { describe, expect, it, vi } from "vitest";

import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createHttpStudioProjectHostFx } from "~/project-authoring/fx/createHttpStudioProjectHostFx";
import { refreshStudioServiceStatusFx } from "~/project-authoring/fx/refreshStudioServiceStatusFx";
import { StudioProjectHost } from "~/project-authoring/service/StudioProjectHost";
import { createProjectApiFixtureFn } from "~test/project-authoring/http/ProjectApi.test/fixture";

describe("createHttpStudioProjectHostFx", () => {
	it("returns unavailable when the HTTP host supplies an invalid readiness response", async () => {
		const fixture = createProjectApiFixtureFn();
		const status = await Effect.runPromise(
			refreshStudioServiceStatusFx.pipe(
				Effect.provideServiceEffect(StudioProjectHost, createHttpStudioProjectHostFx),
				Effect.provideService(BackendConnection, {
					...fixture.connection,
					fetchFn: async () =>
						Response.json({
							type: "unknown",
						}),
				}),
			),
		);
		expect(status).toEqual({
			type: "unavailable",
			message: "The Studio service did not respond.",
		});
	});

	it("rereads the admitted project on first connection and once per reconnect, then releases its listener", async () => {
		const fixture = createProjectApiFixtureFn();
		const listenerFn = vi.fn();
		const host = Effect.runSync(
			createHttpStudioProjectHostFx.pipe(
				Effect.provideService(BackendConnection, {
					...fixture.connection,
					localEvents: fixture.events,
				}),
			),
		);
		const scope = Effect.runSync(Scope.make());
		Effect.runSync(
			host.subscribeProjectChangesFx!(listenerFn, "deleted-project").pipe(
				Effect.provideService(Scope.Scope, scope),
			),
		);
		fixture.emitFn({
			type: "connected",
			generation: crypto.randomUUID(),
		});
		fixture.emitFn({
			type: "project-changed",
			projectId: "project-one",
		});
		fixture.emitFn({
			type: "reconnected",
		});
		fixture.emitFn({
			type: "connected",
			generation: crypto.randomUUID(),
		});
		expect(listenerFn.mock.calls).toEqual([
			[
				"deleted-project",
			],
			[
				"project-one",
			],
			[
				"deleted-project",
			],
		]);
		await Effect.runPromise(Scope.close(scope, Exit.void));
		expect(fixture.listeners.size).toBe(0);
		fixture.emitFn({
			type: "connected",
			generation: crypto.randomUUID(),
		});
		expect(listenerFn).toHaveBeenCalledTimes(3);
	});
});
