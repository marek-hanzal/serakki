// @vitest-environment jsdom

import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Cause, Deferred, Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, Component, type PropsWithChildren } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { ApplicationUserData } from "~/data/service/ApplicationUserData";
import { ApplicationHardReset } from "~/data/service/ApplicationHardReset";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { SettingsHardResetAtom } from "~/settings/atom/SettingsHardResetAtom";
import { SettingsHardReset } from "~/settings/ui/SettingsHardReset";

import { ModelProvider } from "~/settings/ui/ModelProvider";
import { useSettingsModel } from "~/settings/ui/useSettingsModel";

const SettingsControl = () => {
	const model = useSettingsModel({
		onBackFx: Effect.void,
	});
	return (
		<ModelProvider model={model}>
			<SettingsHardReset />
		</ModelProvider>
	);
};

const hardResetFx = vi.fn<() => Effect.Effect<void, unknown>>();
const registries: AtomRegistry.AtomRegistry[] = [];
const roots: Array<ReturnType<typeof createRoot>> = [];
const makeRegistryFn = () => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	registry.mount(SettingsHardResetAtom);
	return registry;
};
class FailureBoundary extends Component<
	PropsWithChildren,
	{
		failed: boolean;
	}
> {
	state = {
		failed: false,
	};
	static getDerivedStateFromError() {
		return {
			failed: true,
		};
	}
	render() {
		return this.state.failed ? null : this.props.children;
	}
}
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() =>
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.mergeAll(
				Layer.succeed(ApplicationUserData, {
					openDirectoryFx: Effect.void,
				}),
				Layer.succeed(ApplicationHardReset, {
					requestFx: Effect.suspend(() => hardResetFx()),
				}),
			),
		),
	),
);
afterAll(() => RendererRuntime.dispose());
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	hardResetFx.mockReset();
});

describe("hard reset Cause admission", () => {
	it("keeps an accepted reset pending across remount and successful native settlement", async () => {
		const release = Effect.runSync(Deferred.make<void>());
		let completeFn: () => void = () => undefined;
		const completed = new Promise<void>((resolveFn) => {
			completeFn = resolveFn;
		});
		hardResetFx.mockReturnValue(
			Deferred.await(release).pipe(Effect.ensuring(Effect.sync(() => completeFn()))),
		);
		const registry = AtomRegistry.make({
			scheduleTask,
		});
		registries.push(registry);
		const unmountFn = registry.mount(SettingsHardResetAtom);
		registry.set(SettingsHardResetAtom, undefined);
		registry.set(SettingsHardResetAtom, undefined);
		await vi.waitFor(() => expect(hardResetFx).toHaveBeenCalledOnce());
		unmountFn();
		registry.mount(SettingsHardResetAtom);
		registry.set(SettingsHardResetAtom, undefined);
		expect(registry.get(SettingsHardResetAtom)).toEqual({
			kind: "pending",
		});
		Effect.runSync(Deferred.succeed(release, undefined));
		await completed;
		expect(registry.get(SettingsHardResetAtom)).toEqual({
			kind: "pending",
		});
		registry.set(SettingsHardResetAtom, undefined);
		expect(hardResetFx).toHaveBeenCalledOnce();
	});

	it.each([
		Cause.combine(Cause.fail(new Error("Reset rejected")), Cause.interrupt()),
	])("throws a fatal Cause from the mounted control and refuses retry: %s", async (cause) => {
		hardResetFx.mockReturnValue(Effect.failCause(cause));
		const registry = makeRegistryFn();
		const router = createRouter({
			routeTree: createRootRoute(),
			history: createMemoryHistory(),
		});
		await router.load();
		const caughtFn = vi.fn();
		const container = document.createElement("div");
		const root = createRoot(container, {
			onCaughtError: caughtFn,
		});
		roots.push(root);
		await act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<FailureBoundary>
						<RouterContextProvider router={router}>
							<SettingsControl />
						</RouterContextProvider>
					</FailureBoundary>
				</RegistryContext.Provider>,
			),
		);
		const button = container.querySelector("button");
		if (button === null) throw new Error("Missing hard reset control.");
		await act(async () => button.click());
		await act(async () => button.click());
		expect(caughtFn).toHaveBeenCalledOnce();
		expect(caughtFn.mock.calls[0][0]).toEqual(cause);
		expect(registry.get(SettingsHardResetAtom)).toEqual({
			kind: "fatal",
			cause,
		});
		registry.set(SettingsHardResetAtom, undefined);
		expect(hardResetFx).toHaveBeenCalledOnce();
	});

	it("keeps pure interruption pending rather than reopening destructive admission", async () => {
		hardResetFx.mockReturnValue(Effect.interrupt);
		const registry = makeRegistryFn();
		registry.set(SettingsHardResetAtom, undefined);
		await vi.waitFor(() => expect(hardResetFx).toHaveBeenCalledOnce());
		await RendererRuntime.runPromise(Effect.yieldNow);
		expect(registry.get(SettingsHardResetAtom)).toEqual({
			kind: "pending",
		});
		registry.set(SettingsHardResetAtom, undefined);
		expect(hardResetFx).toHaveBeenCalledOnce();
	});
});
