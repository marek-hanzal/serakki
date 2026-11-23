import { Effect, Exit, Layer, Scope, SubscriptionRef } from "effect";
import { expect, it, vi } from "vitest";

import { ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";
import { RendererAtomRegistry } from "~/renderer/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { RendererLifecycle } from "~/renderer/service/RendererLifecycle";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { createMemoryStudioLayerFx } from "~web/studio-demo/fx/createMemoryStudioLayerFx";
import { saveProjectConfigFx } from "~studio/project-authoring/fx/saveProjectConfigFx";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { StudioBuildRepository } from "~studio/studio-build/service/StudioBuildRepository";
import { StudioMcp } from "~studio/authoring-mcp/service/StudioMcp";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";
import { studioTestConfig } from "~test/project-authoring/support/studioTestConfig";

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
					config: studioTestConfig,
					version: {
						major: 1,
						minor: 0,
					},
					resources: [
						{
							uid: 401,
							type: "image",
							bytes: Uint8Array.of(1),
						},
						{
							uid: 402,
							type: "artwork",
							bytes: Uint8Array.of(2),
						},
					],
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
				expect(initialBoard.value.board.actors[0]?.itemUid).toBe(101);
				expect(before.resource.game.config.itemById.get(101)?.title).toBe("Water");
				const initialUrl = before.resource.game.getResourceUrlFn(402);
				expect(createObjectUrlFn).not.toHaveBeenCalled();
				expect(yield* useMediaUrlFx(initialUrl, Effect.succeed)).toBe(
					"blob:memory-artwork",
				);
				expect(revokeObjectUrlFn).toHaveBeenCalledExactlyOnceWith("blob:memory-artwork");
				const item = project.config.itemById.get(101);
				if (item === undefined) throw new Error("Seed item is missing");
				yield* saveProjectConfigFx({
					projectId: project.projectId,
					expectedRevision: project.revision,
					config: serializeGameConfigFn({
						...project.config,
						itemById: new Map(project.config.itemById).set(item.uid, {
							...item,
							title: "A tiny ocean",
						}),
					}),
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
				expect(updatedBoard.value.board.actors[0]?.itemUid).toBe(101);
				expect(after.resource.game.config.itemById.get(101)?.title).toBe("A tiny ocean");
				expect(saved.config.itemById.get(101)?.title).toBe("A tiny ocean");
				expect(after.resource.game).not.toBe(before.resource.game);
				const updatedUrl = after.resource.game.getResourceUrlFn(402);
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
