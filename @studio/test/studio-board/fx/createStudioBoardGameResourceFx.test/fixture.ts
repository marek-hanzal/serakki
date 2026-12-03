import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	StudioTestUids as U,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import { Effect, Exit, Scope } from "effect";
import { afterEach, beforeEach, vi } from "vitest";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { studioBoardTestProject } from "~test/studio-board/support/studioBoardTestProject";

/** The Board test project at one revision. */
export const createProject = (revision: number): ProjectPayloadSchema.Type => ({
	...studioBoardTestProject,
	updatedAtMs: revision + 1,
	revision,
});

export const createProjectWithDestinationFn = (
	revision: number,
	spaceUid: number,
): ProjectPayloadSchema.Type => ({
	...createProject(revision),
	config: prepareGameConfigFn({
		...studioTestPayload.config,
		items: {
			...studioTestPayload.config.items,
			[U.water]: {
				...studioTestPayload.config.items[U.water],
				ui: "production",
				production: {
					lines: [
						createLine({
							uid: 2001,
							outcome: {
								type: "sequence",
								outcome: [
									{
										type: "space",
										space: {
											type: "space",
											spaceUid,
										},
									},
								],
							},
						}),
					],
				},
			},
		},
	}),
});

/** Stubs `Worker` with a fresh transport for every test; the returned reader works only inside a test. */
export const installWorkerTransportFn = () => {
	let scope: Scope.Closeable | undefined;
	let transport:
		| Effect.Success<ReturnType<typeof createGameWorkerTransportFixtureFx>>
		| undefined;
	beforeEach(async () => {
		scope = Effect.runSync(Scope.make());
		transport = await Effect.runPromise(
			createGameWorkerTransportFixtureFx().pipe(Scope.provide(scope)),
		);
		vi.stubGlobal("Worker", transport.Worker);
	});
	afterEach(async () => {
		if (scope !== undefined) await Effect.runPromise(Scope.close(scope, Exit.void));
		scope = undefined;
		transport = undefined;
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});
	return () => {
		if (transport === undefined)
			throw new Error("The Worker transport exists only inside a test.");
		return transport;
	};
};
