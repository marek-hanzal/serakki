import { Effect, Exit, Layer, Scope, SubscriptionRef } from "effect";
import { expect, it, vi } from "vitest";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { StudioBoardGameResource } from "~/studio-board/service/StudioBoardGameResource";
import { createMemoryStudioLayerFx } from "~/studio-entry/fx/createMemoryStudioLayerFx";
import { saveFx } from "~/item-authoring/fx/saveFx";
import { StudioBuildRepository } from "~/studio-build/service/StudioBuildRepository";
import { StudioMcp } from "~/authoring-mcp/service/StudioMcp";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

it("wires memory creation and authoring publication into the routed Board and leases binary URLs on use", async () => {
	const scope = Effect.runSync(Scope.make());
	const transport = await Effect.runPromise(
		createGameWorkerTransportFixtureFx().pipe(Scope.provide(scope)),
	);
	vi.stubGlobal("Worker", transport.Worker);
	const createObjectUrlFn = vi.fn(() => "blob:memory-artwork");
	const revokeObjectUrlFn = vi.fn();
	const layer = await Effect.runPromise(
		createMemoryStudioLayerFx({
			projects: [],
			createObjectUrlFn,
			revokeObjectUrlFn,
		}),
	);
	await Effect.runPromise(
		RendererRuntime.installFx(
			layer.pipe(
				Layer.provideMerge(
					Layer.mergeAll(
						Layer.succeed(RendererLifecycle, {
							waitUntilVisibleFx: Effect.succeed(0),
							subscribeSimulationPauseFx: (listenerFn) =>
								Effect.sync(() => listenerFn(false)),
							subscribeSystemPauseFx: () => Effect.void,
						}),
						Layer.succeed(ApplicationDiagnostics, {
							writeApplicationLogFx: () => Effect.void,
							writeDiagnosticRecordFx: () => Effect.void,
						}),
					),
				),
			),
		),
	);
	let unmountFn: (() => void) | undefined;
	try {
		await RendererRuntime.runPromise(
			Effect.gen(function* () {
				const repository = yield* ProjectRepository;
				const board = yield* StudioBoardGameResource;
				expect(yield* Effect.serviceOption(StudioBuildRepository)).toMatchObject({
					_tag: "None",
				});
				expect(yield* Effect.serviceOption(StudioMcp)).toMatchObject({
					_tag: "None",
				});
				const project = yield* repository.createProjectFx({
					config: studioTestPayload.config,
					version: {
						major: 1,
						minor: 0,
					},
					resources: studioTestPayload.resources,
				});
				const atom = StudioProjectAtom(project.projectId);
				unmountFn = RendererAtomRegistry.mount(atom);
				RendererAtomRegistry.set(atom, {
					project,
				});
				yield* board.syncFx(project);
				const before = yield* SubscriptionRef.get(board.state);
				if (before.type !== "ready") throw new Error("Memory Board did not start");
				yield* board.setModeFx("manual", before.resource.game);
				yield* Effect.promise(() =>
					before.resource.game.requestFn({
						op: "session.activate",
						payload: {},
					}),
				);
				const initialBoard = yield* Effect.promise(() =>
					before.resource.game.requestFn({
						op: "board.read",
						payload: {},
					}),
				);
				if (initialBoard.value.kind !== "ready")
					throw new Error("Initial Board unavailable.");
				expect(initialBoard.value.board.actors[0]?.itemUid).toBe("water");
				expect(before.resource.game.config.itemById.get("water")?.title).toBe("Water");
				const initialUrl = before.resource.game.getResourceUrlFn("item-water");
				expect(createObjectUrlFn).not.toHaveBeenCalled();
				expect(yield* useMediaUrlFx(initialUrl, Effect.succeed)).toBe(
					"blob:memory-artwork",
				);
				expect(revokeObjectUrlFn).toHaveBeenCalledExactlyOnceWith("blob:memory-artwork");
				const item = project.config.itemById.get("water");
				if (item === undefined) throw new Error("Seed item is missing");
				yield* saveFx({
					projectId: project.projectId,
					expectedRevision: project.revision,
					config: project.config,
					item: {
						...item,
						title: "A tiny ocean",
					},
				});
				const saved = yield* repository.readProjectFx(project.projectId);
				const published = RendererAtomRegistry.get(atom);
				const after = yield* SubscriptionRef.get(board.state);
				if (saved === null || after.type !== "ready")
					throw new Error("Saved Board is missing");
				expect(published?.revision).toBe(saved.revision);
				expect(after.resource.game.projectRevision).toBe(saved.revision);
				yield* Effect.promise(() =>
					after.resource.game.requestFn({
						op: "session.activate",
						payload: {},
					}),
				);
				const updatedBoard = yield* Effect.promise(() =>
					after.resource.game.requestFn({
						op: "board.read",
						payload: {},
					}),
				);
				if (updatedBoard.value.kind !== "ready")
					throw new Error("Updated Board unavailable.");
				expect(updatedBoard.value.board.actors[0]?.itemUid).toBe("water");
				expect(after.resource.game.config.itemById.get("water")?.title).toBe(
					"A tiny ocean",
				);
				expect(saved.config.itemById.get("water")?.title).toBe("A tiny ocean");
				expect(after.resource.game).not.toBe(before.resource.game);
				const updatedUrl = after.resource.game.getResourceUrlFn("item-water");
				expect(createObjectUrlFn).toHaveBeenCalledTimes(1);
				expect(yield* useMediaUrlFx(updatedUrl, Effect.succeed)).toBe(
					"blob:memory-artwork",
				);
				expect(revokeObjectUrlFn).toHaveBeenCalledTimes(2);
			}),
		);
	} finally {
		await RendererRuntime.dispose();
		unmountFn?.();
		RendererAtomRegistry.dispose();
		await Effect.runPromise(Scope.close(scope, Exit.void));
		vi.unstubAllGlobals();
	}
	expect(createObjectUrlFn).toHaveBeenCalledTimes(2);
	expect(revokeObjectUrlFn).toHaveBeenCalledTimes(2);
});
