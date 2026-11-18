// @vitest-environment jsdom

import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { importStudioResourcesFx } from "~/resource-authoring/fx/importStudioResourcesFx";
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
		studioResourceFiles: null,
	});
	try {
		await expect(
			runtime.runPromise(
				importStudioResourcesFx({
					projectId: "project",
					type: "artwork",
					files: [],
				}),
			),
		).rejects.toMatchObject({
			operation: "upsert-resource",
			message: "Resource imports are unavailable in this Studio.",
		});
		expect(registry.get(StudioProjectAtom("project"))).toBeUndefined();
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
