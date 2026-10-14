import { scheduleTask } from "@effect/atom-react";
import { Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createBrowserRendererLifecycleFx } from "~/application-runtime/fx/createBrowserRendererLifecycleFx";
import { MainMenuExitCommandAtom } from "~/launcher/atom/MainMenuExitCommandAtom";

beforeAll(() =>
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.effect(RendererLifecycle, createBrowserRendererLifecycleFx),
		),
	),
);
afterAll(() => RendererRuntime.dispose());
it("settles forced exit as a typed product rejection when the selected host has no close operation", async () => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	try {
		registry.mount(MainMenuExitCommandAtom);
		registry.set(MainMenuExitCommandAtom, undefined);
		await vi.waitFor(() => {
			const state = registry.get(MainMenuExitCommandAtom);
			expect(state.kind).toBe("error");
			if (state.kind === "error")
				expect(state.error).toMatchObject({
					_tag: "RendererLifecycleError",
					operation: "request-close",
				});
		});
	} finally {
		registry.dispose();
	}
});
