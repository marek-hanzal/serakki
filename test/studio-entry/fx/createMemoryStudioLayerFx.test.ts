import { Effect, Layer, SubscriptionRef } from "effect";
import { expect, it, vi } from "vitest";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { StudioBoardGameResource } from "~/studio-board/service/StudioBoardGameResource";
import { createMemoryStudioLayerFx } from "~/studio-entry/fx/createMemoryStudioLayerFx";
import { saveFx } from "~/item-authoring/fx/saveFx";
import { StudioBuildRepository } from "~/studio-build/service/StudioBuildRepository";
import { StudioMcp } from "~/authoring-mcp/service/StudioMcp";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

it("wires real memory creation and authoring publication into the same routed Board, then releases its binary URLs with the host", async () => {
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
					Layer.succeed(ApplicationDiagnostics, {
						writeApplicationLogFx: () => Effect.void,
						writeDiagnosticRecordFx: () => Effect.void,
					}),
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
				yield* board.setModeFx("manual");
				const before = yield* SubscriptionRef.get(board.state);
				if (before.type !== "ready") throw new Error("Memory Board did not start");
				expect(before.resource.game.getSnapshotFn().items[0]?.item.title).toBe("Water");
				expect(before.resource.game.getResourceUrlFn("item-water")).toBe(
					"blob:memory-artwork",
				);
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
				expect(after.resource.game.getSnapshotFn().items[0]?.item.title).toBe(
					"A tiny ocean",
				);
				expect(saved.config.itemById.get("water")?.title).toBe("A tiny ocean");
				expect(after.resource.game).not.toBe(before.resource.game);
				expect(revokeObjectUrlFn).toHaveBeenCalledTimes(1);
				expect(after.resource.game.getResourceUrlFn("item-water")).toBe(
					"blob:memory-artwork",
				);
			}),
		);
	} finally {
		await RendererRuntime.dispose();
		unmountFn?.();
		RendererAtomRegistry.dispose();
	}
	expect(createObjectUrlFn).toHaveBeenCalledTimes(2);
	expect(revokeObjectUrlFn).toHaveBeenCalledTimes(2);
});
