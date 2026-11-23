import "~electron/test/server/serverfn/mockStartServerFunctions";
import { Effect, Exit, Scope } from "effect";
import { describe, expect, it, vi } from "vitest";

import { StudioConnection } from "~studio/client/service/StudioConnection";
import { createDesktopStudioProjectHostFx } from "~studio/project-authoring/fx/createDesktopStudioProjectHostFx";
import { refreshStudioServiceStatusFx } from "~studio/project-authoring/fx/refreshStudioServiceStatusFx";
import { StudioProjectHost } from "~studio/project-authoring/service/StudioProjectHost";
import { createProjectApiFixtureFn } from "~test/project-authoring/http/ProjectApi.test/fixture";

const readNoPreloadFn = () => {
	throw new Error("These scenarios use no native folder dialog.");
};

describe("createDesktopStudioProjectHostFx", () => {
	it("returns unavailable when the HTTP host supplies an invalid readiness response", async () => {
		const fixture = createProjectApiFixtureFn();
		const status = await Effect.runPromise(
			refreshStudioServiceStatusFx.pipe(
				Effect.provideServiceEffect(
					StudioProjectHost,
					createDesktopStudioProjectHostFx(readNoPreloadFn),
				),
				Effect.provideService(StudioConnection, {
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
		});
	});

	it("rereads the admitted project on first connection and once per reconnect, then releases its listener", async () => {
		const fixture = createProjectApiFixtureFn();
		const listenerFn = vi.fn();
		const host = Effect.runSync(
			createDesktopStudioProjectHostFx(readNoPreloadFn).pipe(
				Effect.provideService(StudioConnection, {
					...fixture.connection,
					localEvents: fixture.events,
				}),
			),
		);
		const scope = Effect.runSync(Scope.make());
		Effect.runSync(
			host
				.subscribeProjectChangesFx(listenerFn, "deleted-project")
				.pipe(Effect.provideService(Scope.Scope, scope)),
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
