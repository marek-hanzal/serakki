// @vitest-environment jsdom

import { Cause, Effect, Exit, ManagedRuntime, Scope } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { createElectronEditorMcpRequestBridgeFx } from "~/authoring-mcp/fx/createElectronEditorMcpRequestBridgeFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { BoardCommandBatchResultSchema } from "~/editor-board/schema/BoardCommandBatchResultSchema";
import { ElectronRendererLayer } from "~/application-runtime/layer/ElectronRendererLayer";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { EditorBoardGameResourceOwnerAtom } from "~/editor-board/atom/EditorBoardGameResourceOwnerAtom";
import { EditorUnsavedChangesOwnerAtom } from "~/authoring-session/atom/EditorUnsavedChangesOwnerAtom";
import { EditorBuildRepository } from "~/editor-build/service/EditorBuildRepository";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";

const lifecycle = vi.hoisted(
	(): {
		events: string[];
		signals: AbortSignal[];
		shutdownCause?: Cause.Cause<unknown>;
	} => ({
		events: [],
		signals: [],
	}),
);
vi.mock("~/editor-board/fx/createEditorBoardGameResourceFx", async (importOriginal) => {
	const original =
		await importOriginal<typeof import("~/editor-board/fx/createEditorBoardGameResourceFx")>();
	return {
		createEditorBoardGameResourceFx: () =>
			original.createEditorBoardGameResourceFx().pipe(
				Effect.map((owner) => ({
					...owner,
					shutdownFx: Effect.sync(() => {
						lifecycle.events.push("board-shutdown");
					}).pipe(
						Effect.andThen(
							Effect.suspend(() =>
								lifecycle.shutdownCause === undefined
									? owner.shutdownFx
									: Effect.failCause(lifecycle.shutdownCause),
							),
						),
					),
				})),
			),
	};
});
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runPromise: (
			_effect: unknown,
			{
				signal,
			}: {
				signal: AbortSignal;
			},
		) => {
			lifecycle.signals.push(signal);
			return new Promise<BoardCommandBatchResultSchema.Type>((_resolveFn, rejectFn) =>
				signal.addEventListener(
					"abort",
					() => {
						lifecycle.events.push("request-abort");
						rejectFn(new Error("Request canceled."));
					},
					{
						once: true,
					},
				),
			);
		},
	},
}));
const startBridgeFx = Effect.gen(function* () {
	const owner = yield* EditorBoardGameResource;
	return yield* Effect.acquireRelease(
		createElectronEditorMcpRequestBridgeFx({
			refreshProjectFn: async () => {
				throw new Error("Unexpected Refresh in Board-only fixture.");
			},
			api: window.serakki.editorMcp,
			owner,
			unsavedChanges: {
				requestLeaveFn: async () => true,
			},
			writeAdmission: {
				isNavigationBlockedFn: () => false,
			},
			router: {
				state: {
					status: "idle",
					matches: [],
				},
				navigate: async () => undefined,
			},
			runEffectFn: (effect, options) => RendererRuntime.runPromise(effect, options),
		}),
		(bridge) => bridge.shutdownFx,
	);
});

afterEach(() => {
	lifecycle.events.length = 0;
	lifecycle.signals.length = 0;
	delete lifecycle.shutdownCause;
	vi.unstubAllGlobals();
});

it("retains the entire Board shutdown Cause as the Scope defect while clearing UI owners", async () => {
	const cause = Cause.combine(
		Cause.fail(new Error("Disposal rejected")),
		Cause.die(new Error("Disposal defect")),
	);
	lifecycle.shutdownCause = cause;
	const runtime = ManagedRuntime.make(ElectronRendererLayer);
	runtime.runSync(EditorBoardGameResource);
	const exit = await Effect.runPromiseExit(runtime.disposeEffect);
	if (Exit.isSuccess(exit)) throw new Error("Expected Board finalizer defect.");
	const defects = exit.cause.reasons.filter(Cause.isDieReason);
	expect(defects.some((reason) => reason.defect === cause)).toBe(true);
	expect(lifecycle.events).toEqual([
		"board-shutdown",
	]);
	expect(RendererAtomRegistry.get(EditorBoardGameResourceOwnerAtom)).toBeUndefined();
	expect(RendererAtomRegistry.get(EditorUnsavedChangesOwnerAtom)).toBeUndefined();
});

it("shares admission and closes native producers and requests before its one shared Board owner", async () => {
	let requestFn: Parameters<SerakkiElectronApi.Api["editorMcp"]["onRequestFn"]>[0] | undefined;
	const buildProjectFn = vi.fn();
	vi.stubGlobal("serakki", {
		editor: {
			buildProjectFn,
		},
		editorMcp: {
			onRequestFn: (listener: NonNullable<typeof requestFn>) => {
				requestFn = listener;
				return () => {
					lifecycle.events.push("request-stream-closed");
				};
			},
			onRequestCancelFn: () => () => {
				lifecycle.events.push("cancel-stream-closed");
			},
			respondRequestFn: vi.fn(),
		},
	});
	const runtime = ManagedRuntime.make(ElectronRendererLayer);
	try {
		const owner = runtime.runSync(EditorBoardGameResource);
		await runtime.runPromise(
			startBridgeFx.pipe(Effect.provideService(Scope.Scope, runtime.scope)),
		);
		expect(RendererAtomRegistry.get(EditorBoardGameResourceOwnerAtom)).toBe(owner);
		const admission = runtime.runSync(ProjectWriteAdmission);
		const releaseFx = runtime.runSync(
			admission.acquireReplacementFx("refresh-project", () => false),
		);
		try {
			await expect(
				runtime.runPromise(
					runtime.runSync(EditorBuildRepository).buildProjectFx({
						projectId: "project",
					}),
				),
			).rejects.toMatchObject({
				operation: "build-project",
			});
		} finally {
			runtime.runSync(releaseFx);
		}
		expect(buildProjectFn).not.toHaveBeenCalled();
		if (requestFn === undefined) throw new Error("Native stream missing.");
		requestFn({
			kind: "board",
			id: "active",
			projectId: "project",
			commands: [],
		});
		expect(lifecycle.signals).toHaveLength(1);
		await runtime.dispose();
		expect(lifecycle.events).toEqual([
			"request-stream-closed",
			"cancel-stream-closed",
			"request-abort",
			"board-shutdown",
		]);
		expect(RendererAtomRegistry.get(EditorBoardGameResourceOwnerAtom)).toBeUndefined();
		expect(RendererAtomRegistry.get(EditorUnsavedChangesOwnerAtom)).toBeUndefined();
	} finally {
		await runtime.dispose();
	}
});

it("rolls back a partly registered native bridge and releases the shared Board exactly once", async () => {
	vi.stubGlobal("serakki", {
		editorMcp: {
			onRequestFn: () => () => {
				lifecycle.events.push("request-stream-closed");
			},
			onRequestCancelFn: () => {
				throw new Error("Cancel subscription failed.");
			},
			respondRequestFn: vi.fn(),
		},
	});
	const runtime = ManagedRuntime.make(ElectronRendererLayer);
	try {
		await expect(
			runtime.runPromise(
				startBridgeFx.pipe(Effect.provideService(Scope.Scope, runtime.scope)),
			),
		).rejects.toThrow("Cancel subscription failed.");
		expect(lifecycle.events).toEqual([
			"request-stream-closed",
		]);
		await runtime.dispose();
		expect(lifecycle.events).toEqual([
			"request-stream-closed",
			"board-shutdown",
		]);
		expect(RendererAtomRegistry.get(EditorBoardGameResourceOwnerAtom)).toBeUndefined();
		expect(RendererAtomRegistry.get(EditorUnsavedChangesOwnerAtom)).toBeUndefined();
		await runtime.dispose();
		expect(lifecycle.events).toEqual([
			"request-stream-closed",
			"board-shutdown",
		]);
	} finally {
		await runtime.dispose();
	}
});
