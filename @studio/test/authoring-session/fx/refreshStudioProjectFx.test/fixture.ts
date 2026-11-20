import type { TestRendererApi } from "~test/support/type/TestRendererApi";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { type Cause, Effect, SubscriptionRef } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, vi } from "vitest";

import { StudioProjectHost } from "~studio/project-authoring/service/StudioProjectHost";
import { createTestStudioProjectHostFx } from "~test/support/fx/createTestStudioProjectHostFx";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioProjectReplacementEpochAtom } from "~studio/authoring-session/atom/StudioProjectReplacementEpochAtom";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { type ProjectWriteAdmissionService } from "~studio/project-authoring/type/ProjectWriteAdmissionService";
import { createProjectWriteAdmissionFx } from "~studio/project-authoring/fx/createProjectWriteAdmissionFx";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { refreshStudioProjectFx } from "~studio/authoring-session/fx/refreshStudioProjectFx";
import {
	studioTestResources,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import { UnusedStudioProjectRepository } from "~test/support/UnusedStudioProjectRepository";

export const project = {
	projectId: "project-one",
	title: studioTestPayload.config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 9,
	revision: 9,
	config: prepareGameConfigFn(studioTestPayload.config),
	resources: studioTestResources,
};

/** Runs one refresh over a synthetic Board, repository, drafts and host, recording their order as events. */
export const runRefresh = async (
	mode: "failure" | "renamed" | "same" | "unchanged" | "unavailable" = "same",
	writeAdmission: ProjectWriteAdmissionService = Effect.runSync(createProjectWriteAdmissionFx),
	recoveryCause?: Cause.Cause<unknown>,
	allowProjectIdChange = true,
) => {
	const events: string[] = [];
	const registry = AtomRegistry.make();
	const state = Effect.runSync(
		SubscriptionRef.make<StudioBoardGameResource.State>({
			type: "idle",
		}),
	);
	const owner = {
		state,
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
		resetFx: () => Effect.void,
		syncFx: (nextProject) =>
			Effect.sync(() => events.push(`board-sync-${nextProject.revision}`)).pipe(
				Effect.andThen(
					recoveryCause === undefined ? Effect.void : Effect.failCause(recoveryCause),
				),
			),
		publishFx: (nextProject) =>
			Effect.sync(() => events.push(`board-publish-${nextProject.revision}`)),
		releaseCurrentFx: Effect.sync(() => events.push("board-release")),
		shutdownFx: Effect.void,
	} satisfies StudioBoardGameResource;
	Effect.runSync(
		Atom.set(StudioProjectAtom(project.projectId), {
			project,
		}).pipe(Effect.provideService(AtomRegistry.AtomRegistry, registry)),
	);
	vi.stubGlobal("window", {
		serakkiStudio: {
			studio: {
				refreshProjectFn: async (request) => {
					events.push("refresh");
					if (mode === "failure" || (mode === "renamed" && !request.allowProjectIdChange))
						return {
							type: "failure",
							error: {
								operation: "refresh-project",
								message: "Refresh failed.",
							},
						};
					return {
						type: "success",
						value: {
							...serializeProjectFn(project),
							projectId: mode === "renamed" ? "project-two" : project.projectId,
							updatedAtMs: mode === "unchanged" ? 9 : 7,
							revision: mode === "unchanged" ? 9 : 7,
						},
					};
				},
			} satisfies Pick<TestRendererApi.Api["studio"], "refreshProjectFn">,
		},
	});
	const repository: ProjectRepository.Service = {
		...UnusedStudioProjectRepository,
		awaitIdleFx: Effect.die("Refresh must settle only its project."),
		awaitProjectIdleFx: (projectId) =>
			Effect.sync(() => {
				expect(projectId).toBe(project.projectId);
				events.push("idle");
			}),
		createProjectFx: () => Effect.die("Unexpected project create."),
		listProjectsFx: Effect.die("Unexpected project list."),
		readProjectFx: () => Effect.die("Unexpected project read."),
		replaceConfigFx: () => Effect.die("Unexpected config write."),
		replaceResourceFx: () => Effect.die("Unexpected resource write."),
		deleteItemFx: () => Effect.die("Unexpected item delete."),
		upsertItemFx: () => Effect.die("Unexpected item write."),
	};
	const unsaved = {
		decideFn: async () => undefined,
		discardAllFn: () => events.push("discard"),
		getSnapshotFn: () => ({
			canSave: false,
			error: undefined,
			hasDirtySession: true,
			promptOpen: false,
			saving: false,
		}),
		refreshFn: () => undefined,
		registerFn: () => () => undefined,
		requestLeaveFn: async () => {
			events.push("prompt");
			return false;
		},
		subscribeFn: () => () => undefined,
	};
	try {
		const exit = await Effect.runPromiseExit(
			refreshStudioProjectFx({
				isNavigationPendingFn: () => false,
				projectId: project.projectId,
				allowProjectIdChange,
			})
				.pipe(
					Effect.provideService(
						ApplicationDiagnostics,
						Effect.runSync(
							createTestApplicationDiagnosticsFx(() =>
								typeof window === "undefined"
									? undefined
									: readTestRendererApiFn()?.diagnostics,
							),
						),
					),
				)
				.pipe(
					Effect.provideService(StudioBoardGameResource, owner),
					Effect.provideService(ProjectRepository, repository),
					Effect.provideService(
						StudioProjectHost,
						mode === "unavailable"
							? {}
							: Effect.runSync(
									createTestStudioProjectHostFx(
										() => readTestRendererApiFn().studio,
									),
								),
					),
					Effect.provideService(ProjectWriteAdmission, writeAdmission),
					Effect.provideService(StudioUnsavedChanges, unsaved),
					Effect.provideService(AtomRegistry.AtomRegistry, registry),
				),
		);
		return {
			events,
			exit,
			published: registry.get(StudioProjectAtom(project.projectId)),
			replacementEpoch: registry.get(StudioProjectReplacementEpochAtom(project.projectId)),
		};
	} finally {
		vi.unstubAllGlobals();
		registry.dispose();
	}
};
