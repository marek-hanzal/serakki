// @vitest-environment jsdom

import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { importEditorResourcesFx } from "~/resource-authoring/fx/importEditorResourcesFx";
import { optimizeEditorResourcesFx } from "~/resource-authoring/fx/optimizeEditorResourcesFx";
import { createTestRendererRuntime } from "~test/support/createTestRendererRuntime";

it("rejects omitted resource tools without native fallback or retaining write admission", async () => {
	const nativeLookupFn = vi.fn(() => {
		throw new Error("Native transport must not be selected.");
	});
	Object.defineProperty(window, "serakki", {
		configurable: true,
		get: nativeLookupFn,
	});
	const { rendererRuntime: runtime, atomRegistry: registry } = createTestRendererRuntime({
		createResourceFx: () => Effect.die("Unexpected installed Game."),
		editorResourceFiles: null,
		editorResourceOptimization: null,
	});
	try {
		await expect(
			runtime.runPromise(
				importEditorResourcesFx({
					projectId: "project",
					source: "files",
					type: "artwork",
					files: [],
				}),
			),
		).rejects.toMatchObject({
			operation: "upsert-resource",
			message: "Resource imports are unavailable in this Editor.",
		});
		await expect(
			runtime.runPromise(
				optimizeEditorResourcesFx({
					projectId: "project",
					expectedRevision: 1,
					type: "artwork",
					resourceUids: [],
				}),
			),
		).rejects.toMatchObject({
			operation: "optimize-resources",
			message: "Resource optimization is unavailable in this Editor.",
		});
		expect(registry.get(EditorProjectAtom("project"))).toBeUndefined();
		await runtime.runPromise(
			Effect.gen(function* () {
				const admission = yield* ProjectWriteAdmission;
				const releaseFx = yield* admission.acquireReplacementFx(
					"refresh-project",
					() => false,
				);
				yield* releaseFx;
			}),
		);
		expect(nativeLookupFn).not.toHaveBeenCalled();
	} finally {
		await runtime.dispose();
		registry.dispose();
		Reflect.deleteProperty(window, "serakki");
	}
});
