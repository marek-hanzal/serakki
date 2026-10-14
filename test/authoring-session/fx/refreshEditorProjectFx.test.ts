import type { TestEditorProjectTransport } from "~test/support/type/TestEditorProjectTransport";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Cause, Effect, Exit, Option, SubscriptionRef } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { describe, expect, it, vi } from "vitest";

import type { EditorProjectTransport } from "~/project-authoring/type/EditorProjectTransport";
import type { ProjectRepositoryService } from "~/project-authoring/service/ProjectRepository";
import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { createTestEditorProjectHostFx } from "~test/support/fx/createTestEditorProjectHostFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorProjectReplacementEpochAtom } from "~/authoring-session/atom/EditorProjectReplacementEpochAtom";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import {
	ProjectWriteAdmission,
	type ProjectWriteAdmissionService,
} from "~/project-authoring/service/ProjectWriteAdmission";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { refreshEditorProjectFx } from "~/authoring-session/fx/refreshEditorProjectFx";
import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";
import { UnusedEditorProjectRepository } from "~test/support/UnusedEditorProjectRepository";

const project = {
	projectId: "project-one",
	title: editorTestPayload.config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 9,
	revision: 9,
	config: prepareGameConfigFn(editorTestPayload.config),
	resources: editorTestResources,
};

const runRefresh = async (
	mode: "failure" | "renamed" | "same" | "unchanged" | "unavailable" = "same",
	writeAdmission: ProjectWriteAdmissionService = Effect.runSync(createProjectWriteAdmissionFx),
	recoveryCause?: Cause.Cause<unknown>,
	allowProjectIdChange = true,
) => {
	const events: string[] = [];
	const registry = AtomRegistry.make();
	const state = Effect.runSync(
		SubscriptionRef.make<EditorBoardGameResource.State>({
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
		advanceNoopFx: () => Effect.void,
		releaseCurrentFx: Effect.sync(() => events.push("board-release")),
		shutdownFx: Effect.void,
	} satisfies EditorBoardGameResource;
	Effect.runSync(
		Atom.set(EditorProjectAtom(project.projectId), {
			project,
		}).pipe(Effect.provideService(AtomRegistry.AtomRegistry, registry)),
	);
	vi.stubGlobal("window", {
		serakki: {
			editor: {
				refreshProjectFn: async (
					request: TestEditorProjectTransport.RefreshProjectRequest,
				): Promise<EditorProjectTransport.Result<TestEditorProjectTransport.Project>> => {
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
			},
		},
	});
	const repository: ProjectRepositoryService = {
		...UnusedEditorProjectRepository,
		awaitIdleFx: Effect.sync(() => events.push("idle")),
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
			refreshEditorProjectFx({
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
					Effect.provideService(EditorBoardGameResource, owner),
					Effect.provideService(ProjectRepository, repository),
					Effect.provideService(
						EditorProjectHost,
						mode === "unavailable"
							? {}
							: Effect.runSync(
									createTestEditorProjectHostFx(
										() => readTestRendererApiFn().editor,
									),
								),
					),
					Effect.provideService(ProjectWriteAdmission, writeAdmission),
					Effect.provideService(EditorUnsavedChanges, unsaved),
					Effect.provideService(AtomRegistry.AtomRegistry, registry),
				),
		);
		return {
			events,
			exit,
			published: registry.get(EditorProjectAtom(project.projectId)),
			replacementEpoch: registry.get(EditorProjectReplacementEpochAtom(project.projectId)),
		};
	} finally {
		vi.unstubAllGlobals();
		registry.dispose();
	}
};

describe("refreshEditorProjectFx", () => {
	it("hard-discards drafts only after the filesystem refresh succeeds", async () => {
		const result = await runRefresh();
		expect(Exit.isSuccess(result.exit)).toBe(true);
		expect(result.events).toEqual([
			"idle",
			"board-release",
			"refresh",
			"discard",
			"board-publish-7",
			"board-sync-7",
		]);
		expect(result.published?.revision).toBe(7);
		expect(result.replacementEpoch).toBe(1);
	});

	it("replaces drafts, Board and UI projections even when the disk revision is unchanged", async () => {
		const result = await runRefresh("unchanged");
		expect(Exit.isSuccess(result.exit)).toBe(true);
		expect(result.events).toEqual([
			"idle",
			"board-release",
			"refresh",
			"discard",
			"board-publish-9",
			"board-sync-9",
		]);
		expect(result.published?.revision).toBe(project.revision);
		expect(result.replacementEpoch).toBe(1);
	});

	it("returns a renamed project for route replacement without publishing under the old ID", async () => {
		const result = await runRefresh("renamed");
		expect(Exit.isSuccess(result.exit)).toBe(true);
		if (Exit.isSuccess(result.exit)) expect(result.exit.value.projectId).toBe("project-two");
		expect(result.events).toEqual([
			"idle",
			"board-release",
			"refresh",
			"discard",
		]);
		expect(result.published?.revision).toBe(9);
		expect(result.replacementEpoch).toBe(0);
	});

	it("preserves drafts and the mounted project when MCP refuses an external identity change", async () => {
		const result = await runRefresh("renamed", undefined, undefined, false);
		expect(Exit.isFailure(result.exit)).toBe(true);
		expect(result.events).toEqual([
			"idle",
			"board-release",
			"refresh",
			"board-sync-9",
		]);
		expect(result.published?.projectId).toBe(project.projectId);
		expect(result.published?.revision).toBe(9);
		expect(result.replacementEpoch).toBe(0);
	});

	it("restores the mounted Board when filesystem refresh fails", async () => {
		const result = await runRefresh("failure");
		expect(Exit.isFailure(result.exit)).toBe(true);
		expect(result.events).toEqual([
			"idle",
			"board-release",
			"refresh",
			"board-sync-9",
		]);
		expect(result.published?.revision).toBe(9);
		expect(result.replacementEpoch).toBe(0);
	});

	it("preserves a mixed Board recovery Cause after a typed filesystem refresh rejection", async () => {
		const rejection = new Error("Board recovery rejected");
		const defect = new Error("Board recovery defect");
		const cause = Cause.combine(Cause.fail(rejection), Cause.die(defect));
		const result = await runRefresh("failure", undefined, cause);
		if (Exit.isSuccess(result.exit)) throw new Error("Expected Board recovery failure.");
		expect(
			result.exit.cause.reasons
				.filter(Cause.isDieReason)
				.some((reason) => reason.defect === defect),
		).toBe(true);
		expect(
			result.exit.cause.reasons
				.filter(Cause.isFailReason)
				.some((reason) => reason.error === rejection),
		).toBe(true);
		expect(result.events).toEqual([
			"idle",
			"board-release",
			"refresh",
			"board-sync-9",
		]);
		expect(result.published?.revision).toBe(9);
		expect(result.replacementEpoch).toBe(0);
	});

	it("reports replacement ownership collisions without touching mounted state", async () => {
		const writeAdmission = Effect.runSync(createProjectWriteAdmissionFx);
		const releaseFx = Effect.runSync(
			writeAdmission.acquireReplacementFx("rename-project", () => false),
		);
		try {
			const result = await runRefresh("same", writeAdmission);
			expect(Exit.isFailure(result.exit)).toBe(true);
			if (Exit.isFailure(result.exit)) {
				expect(Cause.hasDies(result.exit.cause)).toBe(false);
				expect(Option.isSome(Cause.findErrorOption(result.exit.cause))).toBe(true);
			}
			expect(result.events).toEqual([]);
			expect(result.published?.revision).toBe(9);
			expect(result.replacementEpoch).toBe(0);
		} finally {
			Effect.runSync(releaseFx);
		}
	});
});

it("rejects unavailable refresh before releasing the mounted Board or drafts", async () => {
	const result = await runRefresh("unavailable");
	expect(Exit.isFailure(result.exit)).toBe(true);
	if (Exit.isFailure(result.exit))
		expect(Option.getOrUndefined(Cause.findErrorOption(result.exit.cause))).toMatchObject({
			_tag: "EditorProjectRepositoryError",
			operation: "refresh-project",
		});
	expect(result.events).toEqual([]);
	expect(result.published?.revision).toBe(9);
	expect(result.replacementEpoch).toBe(0);
});
