// @vitest-environment jsdom

import { Effect, Exit, ManagedRuntime } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import type { BoardCommandBatchResult } from "~/editor-board/type/BoardCommandBatchResult";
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
					}).pipe(Effect.andThen(owner.shutdownFx)),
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
			return new Promise<BoardCommandBatchResult>((_resolveFn, rejectFn) =>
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
afterEach(() => {
	lifecycle.events.length = 0;
	lifecycle.signals.length = 0;
	vi.unstubAllGlobals();
});

it("shares admission and closes native producers and requests before its one shared Board owner", async () => {
	let requestFn:
		| Parameters<SerakkiElectronApi.Api["editorMcp"]["onBoardCommandFn"]>[0]
		| undefined;
	const buildProjectFn = vi.fn();
	vi.stubGlobal("serakki", {
		editor: {
			buildProjectFn,
		},
		editorMcp: {
			onBoardCommandFn: (listener: NonNullable<typeof requestFn>) => {
				requestFn = listener;
				return () => {
					lifecycle.events.push("request-stream-closed");
				};
			},
			onBoardCommandCancelFn: () => () => {
				lifecycle.events.push("cancel-stream-closed");
			},
			respondBoardCommandFn: vi.fn(),
		},
	});
	const runtime = ManagedRuntime.make(ElectronRendererLayer);
	try {
		const owner = runtime.runSync(EditorBoardGameResource);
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
			onBoardCommandFn: () => () => {
				lifecycle.events.push("request-stream-closed");
			},
			onBoardCommandCancelFn: () => {
				throw new Error("Cancel subscription failed.");
			},
			respondBoardCommandFn: vi.fn(),
		},
	});
	const runtime = ManagedRuntime.make(ElectronRendererLayer);
	try {
		const exit = runtime.runSyncExit(EditorBoardGameResource);
		expect(Exit.isFailure(exit)).toBe(true);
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
