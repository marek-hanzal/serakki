// @vitest-environment jsdom
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { useSettingsModel } from "~/application-settings/ui/useSettingsModel";
import { useHostedGameSettingsModel } from "~/cloud-game/ui/useHostedGameSettingsModel";

const state = vi.hoisted(() => ({
	navigateFn: vi.fn<() => Promise<void>>(),
	params: {
		packageId: "exact.package",
	},
	game: {
		committedTransitionAtom: {},
	},
}));
vi.mock("@tanstack/react-router", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("@tanstack/react-router")>()),
	useNavigate: () => state.navigateFn,
	useParams: () => state.params,
}));
vi.mock("~/game-presentation/ui/useGameEngine", () => ({
	useGameEngine: () => state.game,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => Effect.runPromise(RendererRuntime.installFx(Layer.empty)));
beforeEach(() => {
	state.navigateFn.mockReset().mockResolvedValue(undefined);
	state.params = {
		packageId: "exact.package",
	};
	state.game = {
		committedTransitionAtom: {},
	};
});
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
	vi.restoreAllMocks();
});
afterAll(async () => {
	await RendererRuntime.dispose();
	RendererAtomRegistry.dispose();
});
const renderModel = async () => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	let model: useSettingsModel.Output | undefined;
	const Probe = ({ layoutFn }: { layoutFn?: () => void }) => {
		model = useHostedGameSettingsModel();
		useLayoutEffect(
			() => layoutFn?.(),
			[
				layoutFn,
			],
		);
		return null;
	};
	const root = createRoot(document.createElement("div"));
	const renderFn = (layoutFn?: () => void) =>
		act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<Probe layoutFn={layoutFn} />
				</RegistryContext.Provider>,
			),
		);
	cleanups.push(async () => {
		await act(async () => root.unmount());
		registry.dispose();
	});
	await renderFn();
	return {
		renderFn,
		unmountFn: () => act(async () => root.render(null)),
		readFn: () => {
			if (model === undefined) throw new Error("Settings model missing.");
			return model;
		},
	};
};
const escapeFn = () =>
	new KeyboardEvent("keydown", {
		key: "Escape",
		cancelable: true,
	});

it("admits Back across a metadata wrapper and blocks same-stack Escape without consuming it", async () => {
	let completeFn = () => {};
	state.navigateFn.mockReturnValueOnce(
		new Promise<void>((resolveFn) => {
			completeFn = resolveFn;
		}),
	);
	const { readFn, renderFn } = await renderModel();
	const backFn = readFn().goBackFn;
	state.game = {
		...state.game,
	};
	await renderFn();
	const escape = escapeFn();
	await act(async () => {
		backFn();
		window.dispatchEvent(escape);
		readFn().goBackFn();
	});
	expect(state.navigateFn).toHaveBeenCalledExactlyOnceWith({
		to: "/my/game/$packageId/board",
		params: state.params,
		search: {},
	});
	expect(readFn().blocked).toBe(true);
	expect(escape.defaultPrevented).toBe(false);
	await act(async () => completeFn());
	expect(readFn().blocked).toBe(false);
});

it("retires Back and the old passive Escape listener during same-package session, package changes and unmount", async () => {
	const addFn = vi.spyOn(window, "addEventListener");
	const { readFn, renderFn, unmountFn } = await renderModel();
	for (const changeFn of [
		() => {
			state.game = {
				committedTransitionAtom: {},
			};
		},
		() => {
			state.params = {
				packageId: "next.package",
			};
		},
	]) {
		const oldBackFn = readFn().goBackFn;
		const listener = addFn.mock.calls.filter(([kind]) => kind === "keydown").at(-1)?.[1];
		if (typeof listener !== "function") throw new Error("Expected Settings keydown listener.");
		const escape = escapeFn();
		changeFn();
		await renderFn(() => {
			oldBackFn();
			listener(escape);
		});
		expect(state.navigateFn).not.toHaveBeenCalled();
		expect(escape.defaultPrevented).toBe(false);
	}
	const acceptedEscape = escapeFn();
	await act(async () => window.dispatchEvent(acceptedEscape));
	expect(acceptedEscape.defaultPrevented).toBe(true);
	expect(state.navigateFn).toHaveBeenCalledExactlyOnceWith({
		to: "/my/game/$packageId/board",
		params: {
			packageId: "next.package",
		},
		search: {},
	});
	const lastFn = readFn().goBackFn;
	const listener = addFn.mock.calls.filter(([kind]) => kind === "keydown").at(-1)?.[1];
	if (typeof listener !== "function") throw new Error("Expected Settings keydown listener.");
	await unmountFn();
	const escape = escapeFn();
	await act(async () => {
		lastFn();
		listener(escape);
	});
	expect(state.navigateFn).toHaveBeenCalledTimes(1);
	expect(escape.defaultPrevented).toBe(false);
});

it("retains accepted navigation through Game replacement and remount, then permits retry after its exact typed rejection", async () => {
	let rejectFn = (_error: Error) => {};
	state.navigateFn.mockReturnValueOnce(
		new Promise<void>((_resolveFn, failFn) => {
			rejectFn = failFn;
		}),
	);
	const { readFn, renderFn, unmountFn } = await renderModel();
	await act(async () => readFn().goBackFn());
	state.game = {
		committedTransitionAtom: {},
	};
	await renderFn();
	await unmountFn();
	await renderFn();
	expect(readFn().blocked).toBe(true);
	await act(async () => readFn().goBackFn());
	expect(state.navigateFn).toHaveBeenCalledTimes(1);
	const rejected = new Error("Navigation rejected");
	await act(async () => rejectFn(rejected));
	expect(readFn().status).toEqual({
		kind: "navigation-error",
		error: rejected,
	});
	expect(readFn().blocked).toBe(false);
	await act(async () => readFn().goBackFn());
	expect(state.navigateFn).toHaveBeenCalledTimes(2);
	expect(readFn().blocked).toBe(false);
});
