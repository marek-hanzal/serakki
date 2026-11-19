import { Effect, Exit, Layer, ManagedRuntime, Scope, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it, vi } from "vitest";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { StudioSessionLayer } from "~studio/authoring-session/layer/StudioSessionLayer";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { StudioUnsavedChangesOwnerAtom } from "~studio/authoring-session/atom/StudioUnsavedChangesOwnerAtom";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { StudioBoardGameResourceOwnerAtom } from "~studio/studio-board/atom/StudioBoardGameResourceOwnerAtom";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";

it("owns host-injected Board resources and exact UI projections until the Studio scope closes", async () => {
	const transportScope = Effect.runSync(Scope.make());
	const transport = await Effect.runPromise(
		createGameWorkerTransportFixtureFx().pipe(Scope.provide(transportScope)),
	);
	vi.stubGlobal("Worker", transport.Worker);
	const registry = AtomRegistry.make();
	const events: string[] = [];
	const resourceUrls: ProjectResourceUrls = {
		openSessionFx: () =>
			Effect.acquireRelease(
				Effect.sync(() => {
					events.push("resource-acquired");
					return {
						readUrlFn: ({ resourceUid }: ProjectResourceUrls.Identity) =>
							`memory:${resourceUid}`,
					};
				}),
				() =>
					Effect.sync(() => {
						events.push("resource-released");
					}),
			),
	};
	const diagnostics: ApplicationDiagnostics = {
		writeApplicationLogFx: () => Effect.void,
		writeDiagnosticRecordFx: (record) =>
			Effect.sync(() => {
				events.push(record.event);
			}),
	};
	const runtime = ManagedRuntime.make(
		StudioSessionLayer.pipe(
			Layer.provide(
				Layer.mergeAll(
					Layer.succeed(AtomRegistry.AtomRegistry, registry),
					Layer.succeed(RendererLifecycle, IdleRendererLifecycle),
					Layer.succeed(ApplicationDiagnostics, diagnostics),
					Layer.succeed(ProjectResourceUrls, resourceUrls),
				),
			),
		),
	);
	try {
		const owner = runtime.runSync(StudioBoardGameResource);
		expect(registry.get(StudioBoardGameResourceOwnerAtom)).toBe(owner);
		expect(registry.get(StudioUnsavedChangesOwnerAtom)).toBe(
			runtime.runSync(StudioUnsavedChanges),
		);
		expect(events).toEqual([]);
		await runtime.runPromise(
			owner.syncFx({
				projectId: "neutral-studio",
				title: "Studio",
				version: {
					major: 1,
					minor: 0,
				},
				createdAtMs: 1,
				updatedAtMs: 1,
				revision: 1,
				config: prepareGameConfigFn(studioTestPayload.config),
				resources: studioTestResources,
			}),
		);
		const state = await runtime.runPromise(SubscriptionRef.get(owner.state));
		if (state.type !== "ready")
			throw new Error("Board failed to open through the injected host.");
		const resource = studioTestResources[0];
		if (resource === undefined) throw new Error("Synthetic resource missing.");
		expect(state.resource.game.getResourceUrlFn(resource.uid)).toBe(`memory:${resource.uid}`);
		await runtime.dispose();
		expect(events.filter((event) => event === "resource-released")).toHaveLength(1);
		expect(events.indexOf("session-ended")).toBeLessThan(events.indexOf("resource-released"));
		expect(registry.get(StudioBoardGameResourceOwnerAtom)).toBeUndefined();
		expect(registry.get(StudioUnsavedChangesOwnerAtom)).toBeUndefined();
	} finally {
		await runtime.dispose();
		registry.dispose();
		await Effect.runPromise(Scope.close(transportScope, Exit.void));
		vi.unstubAllGlobals();
	}
});
