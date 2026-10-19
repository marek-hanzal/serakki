// @vitest-environment jsdom
import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./BuildPublication.test/fixture";

const actions = vi.hoisted(() => ({
	build: vi.fn(),
	save: vi.fn(),
	install: vi.fn(),
	confirm: vi.fn(),
	cancel: vi.fn(),
	dismiss: vi.fn(),
}));
// These concrete lower owners already prove artifact identity/settlement. This suite owns Shell intake wiring.
vi.mock("~/editor-build/ui/useEditorBuildArtifactController", () => ({
	useEditorBuildArtifactController: () => ({
		buildFn: actions.build,
		dismissValidationFn: actions.dismiss,
	}),
}));
vi.mock("~/editor-build/ui/useEditorBuildSaveController", () => ({
	useEditorBuildSaveController: () => ({
		saveArtifactFn: actions.save,
	}),
}));
vi.mock("~/editor-build/ui/useEditorBuildInstallController", () => ({
	useEditorBuildInstallController: () => ({
		installArtifactFn: actions.install,
		confirmInstallFn: actions.confirm,
		cancelInstallFn: actions.cancel,
	}),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	vi.clearAllMocks();
});
const invokeFn = (
	c: ReturnType<Awaited<ReturnType<typeof createFixtureFn>>["readControllerFn"]>,
) => {
	c.buildFn();
	c.saveArtifactFn?.();
	c.installArtifactFn();
	c.confirmInstallFn();
	c.cancelInstallFn();
	c.dismissValidationFn();
	c.setMajorFn(7);
};
it.each([
	"Exit",
	"Refresh",
])(
	"rejects captured Build actions/version during and after %s without retiring fresh actions",
	async (command) => {
		fixture = await createFixtureFn(`build-admission-${command.toLowerCase()}`);
		const f = fixture;
		const old = f.readControllerFn();
		const original = old.version;
		const gate = Promise.withResolvers<void>();
		f.awaitIdleFn.mockImplementation(async () => {
			await gate.promise;
			return {
				type: "success",
				value: undefined,
			};
		});
		try {
			await act(async () => {
				if (command === "Exit") f.exitFn();
				else f.refreshFn();
				invokeFn(old);
			});
			await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
			for (const action of Object.values(actions)) expect(action).not.toHaveBeenCalled();
			expect(f.readControllerFn().version).toEqual(original);
		} finally {
			await act(async () => gate.resolve());
		}
		await act(async () => vi.waitFor(() => expect(f.isPendingFn()).toBe(false)));
		await act(async () => invokeFn(old));
		for (const action of Object.values(actions)) expect(action).not.toHaveBeenCalled();
		await act(async () => invokeFn(f.readControllerFn()));
		for (const action of Object.values(actions)) expect(action).toHaveBeenCalledOnce();
		expect(f.readControllerFn().version.major).toBe(7);
	},
);
