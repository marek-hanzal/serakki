import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectCommitPayloadSchema } from "~studio/project-authoring/schema/ProjectCommitPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect, SubscriptionRef } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, describe, expect, it, vi } from "vitest";

import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { publishStudioProjectFx } from "~studio/authoring-session/fx/publishStudioProjectFx";
import { StudioBoardGameResourceOwnerAtom } from "~studio/studio-board/atom/StudioBoardGameResourceOwnerAtom";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";

import {
	studioTestResources,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";

const registries: AtomRegistry.AtomRegistry[] = [];

const createProject = (revision: number): ProjectPayloadSchema.Type => ({
	projectId: "project",
	title: studioTestPayload.config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: revision + 1,
	revision,
	config: prepareGameConfigFn(studioTestPayload.config),
	resources: studioTestResources,
});

const createCommit = (
	previousRevision: number,
	revision: number,
): ProjectCommitPayloadSchema.Type => {
	const project = createProject(revision);
	return {
		...project,
		previousRevision,
	};
};

afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
});

describe("publishStudioProjectFx", () => {
	it("publishes the latest composed revision through its lifecycle service when an earlier commit arrives late", async () => {
		const registry = AtomRegistry.make();
		registries.push(registry);
		const projectAtom = StudioProjectAtom("project");
		registry.mount(projectAtom);
		registry.set(projectAtom, {
			project: createProject(0),
		});
		await Effect.runPromise(
			Atom.set(projectAtom, {
				commit: createCommit(1, 2),
			}).pipe(Effect.provideService(AtomRegistry.AtomRegistry, registry)),
		);
		const publishFx = vi.fn<StudioBoardGameResource["publishFx"]>(() => Effect.void);
		const owner: StudioBoardGameResource = {
			manualMode: Effect.runSync(SubscriptionRef.make(false)),
			setModeFx: () => Effect.void,
			runCommandsFx: () =>
				Effect.succeed({
					status: "success" as const,
					steps: [],
					text: "",
					screenshots: [],
				}),
			registerSceneCaptureFn: () => () => undefined,
			state: Effect.runSync(
				SubscriptionRef.make<StudioBoardGameResource.State>({
					type: "idle",
				}),
			),
			resetFx: () => Effect.void,
			syncFx: () => Effect.void,
			publishFx,
			releaseCurrentFx: Effect.void,
			shutdownFx: Effect.void,
		};
		await Effect.runPromise(
			Atom.set(StudioBoardGameResourceOwnerAtom, {
				...owner,
				publishFx: () => Effect.die("UI projection must not own Board publication."),
			}).pipe(Effect.provideService(AtomRegistry.AtomRegistry, registry)),
		);

		await Effect.runPromise(
			publishStudioProjectFx("project", {
				commit: createCommit(0, 1),
			}).pipe(
				Effect.provideService(StudioBoardGameResource, owner),
				Effect.provideService(AtomRegistry.AtomRegistry, registry),
			),
		);

		expect(publishFx).toHaveBeenCalledWith(
			expect.objectContaining({
				revision: 2,
			}),
		);
		expect(registry.get(projectAtom)?.revision).toBe(2);
	});
});
