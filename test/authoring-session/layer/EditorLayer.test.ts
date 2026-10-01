import { Effect, Layer, ManagedRuntime, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it } from "vitest";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { EditorLayer } from "~/authoring-session/layer/EditorLayer";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { EditorUnsavedChangesOwnerAtom } from "~/authoring-session/atom/EditorUnsavedChangesOwnerAtom";
import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { EditorBoardGameResourceOwnerAtom } from "~/editor-board/atom/EditorBoardGameResourceOwnerAtom";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	editorTestPayload,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";

it("owns host-injected Board resources and exact UI projections until the Editor scope closes", async () => {
	const registry = AtomRegistry.make();
	const events: string[] = [];
	const resourceUrls: ProjectResourceUrls = {
		openSessionFx: Effect.acquireRelease(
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
		openDirectoryFx: Effect.die("Unused directory"),
		exportFx: Effect.die("Unused export"),
	};
	const runtime = ManagedRuntime.make(
		EditorLayer.pipe(
			Layer.provide(
				Layer.mergeAll(
					Layer.succeed(AtomRegistry.AtomRegistry, registry),
					Layer.succeed(ApplicationDiagnostics, diagnostics),
					Layer.succeed(ProjectResourceUrls, resourceUrls),
				),
			),
		),
	);
	try {
		const owner = runtime.runSync(EditorBoardGameResource);
		expect(registry.get(EditorBoardGameResourceOwnerAtom)).toBe(owner);
		expect(registry.get(EditorUnsavedChangesOwnerAtom)).toBe(
			runtime.runSync(EditorUnsavedChanges),
		);
		expect(events).toEqual([]);
		await runtime.runPromise(
			owner.syncFx({
				projectId: "neutral-editor",
				title: "Editor",
				version: {
					major: 1,
					minor: 0,
				},
				createdAtMs: 1,
				updatedAtMs: 1,
				revision: 1,
				config: prepareGameConfigFn(editorTestPayload.config),
				resources: editorTestResources,
			}),
		);
		const state = await runtime.runPromise(SubscriptionRef.get(owner.state));
		if (state.type !== "ready")
			throw new Error("Board failed to open through the injected host.");
		const resource = editorTestResources[0];
		if (resource === undefined) throw new Error("Synthetic resource missing.");
		expect(state.resource.game.getResourceUrlFn(resource.uid)).toBe(`memory:${resource.uid}`);
		await runtime.dispose();
		expect(events.filter((event) => event === "resource-released")).toHaveLength(1);
		expect(events.indexOf("session-ended")).toBeLessThan(events.indexOf("resource-released"));
		expect(registry.get(EditorBoardGameResourceOwnerAtom)).toBeUndefined();
		expect(registry.get(EditorUnsavedChangesOwnerAtom)).toBeUndefined();
	} finally {
		await runtime.dispose();
		registry.dispose();
	}
});
