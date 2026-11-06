import { fromJSON } from "seroval";
import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Effect, Exit, Scope } from "effect";
import { describe, expect, it, vi } from "vitest";

import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createHttpStudioProjectHostFx } from "~/project-authoring/fx/createHttpStudioProjectHostFx";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { createProjectApiFixtureFn } from "~test/project-authoring/http/ProjectApi.test/fixture";

describe("createHttpStudioProjectHostFx", () => {
	it("constructs before backend readiness and returns typed operation failures", async () => {
		const fixture = createProjectApiFixtureFn();
		const cause = new Error("Backend unavailable.");
		const host = Effect.runSync(
			createHttpStudioProjectHostFx.pipe(
				Effect.provideService(BackendConnection, {
					...fixture.connection,
					readyFx: Effect.fail(cause),
				}),
			),
		);
		expect(fixture.connection.fetchFn).not.toHaveBeenCalled();
		const failure = await Effect.runPromise(Effect.flip(host.refreshProjectFx("project-one")));
		expect(failure).toBeInstanceOf(ProjectRepositoryError);
		expect(failure).toMatchObject({
			operation: "refresh-project",
			cause,
		});
	});
	it("transports the accepted Refresh token alongside the canonical project", async () => {
		const fixture = createProjectApiFixtureFn();
		const host = Effect.runSync(
			createHttpStudioProjectHostFx.pipe(
				Effect.provideService(BackendConnection, fixture.connection),
			),
		);
		const { project, token } = await Effect.runPromise(host.refreshProjectFx("project-one"));
		expect(token).toBe("refresh-token");
		expect(project.config.itemById.has("water")).toBe(true);
	});
	it("rejects malformed refresh before publishing and preserves refresh admission options", async () => {
		const fixture = createProjectApiFixtureFn();
		const fetchFn = vi.fn<typeof fetch>(async () =>
			Response.json({
				type: "success",
				value: {
					revision: -1,
				},
			}),
		);
		const host = Effect.runSync(
			createHttpStudioProjectHostFx.pipe(
				Effect.provideService(BackendConnection, {
					...fixture.connection,
					fetchFn,
				}),
			),
		);
		const failure = await Effect.runPromise(
			Effect.flip(
				host.refreshProjectFx("project-one", {
					allowProjectIdChange: false,
				}),
			),
		);
		expect(failure).toMatchObject({
			operation: "refresh-project",
			message: "The Studio project refresh response is invalid.",
		});
		const [input, init] = fetchFn.mock.calls[0]!;
		expect(fromJSON(await new Request(input, init).json())).toEqual({
			projectId: "project-one",
			allowProjectIdChange: false,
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
