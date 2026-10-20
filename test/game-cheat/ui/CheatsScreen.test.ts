// @vitest-environment jsdom

import { Effect } from "effect";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Route as CheatsRouteDefinition } from "~/@routes/desktop/game/$packageId/cheats";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const state = vi.hoisted(() => ({
	available: true,
	back: vi.fn(),
	blocked: true,
	game: {
		directory: {
			packageId: "package:cheats",
		},
		saveKey: {
			packageId: "package:cheats",
		},
	},
	listeners: new Set<() => void>(),
	navigate: vi.fn(() => Promise.resolve()),
	publishBlocked: (blocked: boolean) => {
		state.blocked = blocked;
		for (const listener of state.listeners) listener();
	},
}));

vi.mock("@tanstack/react-router", () => ({
	createFileRoute: () => (options: object) => ({
		options,
	}),
	redirect: vi.fn(),
	useNavigate: () => state.navigate,
	useRouter: () => ({
		history: {
			back: state.back,
			canGoBack: () => true,
		},
	}),
}));
vi.mock("~/game-shell/ui/PlayableGameResources", async () => {
	const { Fragment } = await import("react");
	return {
		PlayableGameResources: Fragment,
	};
});
vi.mock("~/game-presentation/ui/usePackageGameEngine", () => {
	const useGameEngine = () => state.game;
	return {
		useGameEngine,
		usePackageGameEngine: useGameEngine,
	};
});
vi.mock("~/application-settings/ui/useCheatAvailability", async () => {
	const { useSyncExternalStore } = await import("react");
	return {
		useCheatAvailability: () => {
			const available = useSyncExternalStore(
				(listener) => {
					state.listeners.add(listener);
					return () => state.listeners.delete(listener);
				},
				() => state.available,
				() => state.available,
			);
			return {
				available,
			};
		},
	};
});
vi.mock("~/game-cheat/ui/useCheatsModel", async () => {
	const { useSyncExternalStore } = await import("react");
	return {
		useCheatsModel: () => {
			const blocked = useSyncExternalStore(
				(listener) => {
					state.listeners.add(listener);
					return () => state.listeners.delete(listener);
				},
				() => state.blocked,
				() => state.blocked,
			);
			return {
				blocked,
				enabled: true,
				speedUpGameplay: false,
				requestExitFn: (runFx: import("effect").Effect.Effect<void, unknown>) => {
					if (state.blocked) return;
					state.publishBlocked(true);
					void Effect.runPromise(runFx)
						.catch(() => undefined)
						.finally(() => state.publishBlocked(false));
				},
				status: {
					kind: "idle" as const,
				},
				setEnabledFn: vi.fn(),
				setSpeedUpGameplayFn: vi.fn(),
			};
		},
	};
});
vi.mock("~/game-cheat/ui/Cheats", async () => {
	const { createElement } = await import("react");
	return {
		Cheats: ({
			model,
			onBackFn,
		}: {
			readonly model: {
				readonly blocked: boolean;
			};
			readonly onBackFn: () => void;
		}) => {
			return createElement(
				"button",
				{
					disabled: model.blocked,
					onClick: onBackFn,
					type: "button",
				},
				"Back to game",
			);
		},
	};
});

const CheatsScreen = CheatsRouteDefinition.options.component;
if (CheatsScreen === undefined) throw new Error("Cheats route component is missing.");

const roots: Array<ReturnType<typeof createRoot>> = [];

beforeEach(() => {
	state.available = true;
	state.back.mockReset();
	state.blocked = true;
	state.game = {
		directory: {
			packageId: "package:cheats",
		},
		saveKey: {
			packageId: "package:cheats",
		},
	};
	state.listeners.clear();
	state.navigate.mockClear();
});

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

describe("CheatsScreen", () => {
	it("wires settled Escape to browser history", async () => {
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		await act(async () => {
			root.render(createElement(CheatsScreen));
		});

		await act(async () => state.publishBlocked(false));
		await act(async () => {
			window.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Escape",
					bubbles: true,
					cancelable: true,
				}),
			);
		});
		expect(state.back).toHaveBeenCalledOnce();
		expect(state.navigate).not.toHaveBeenCalled();
	});

	it("replace-navigates to the exact Board after revocation", async () => {
		state.blocked = false;
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);

		await act(async () => {
			root.render(createElement(CheatsScreen));
		});
		await act(async () => {
			state.available = false;
			for (const listener of state.listeners) listener();
		});
		await vi.waitFor(() => expect(state.navigate).toHaveBeenCalledOnce());
		expect(state.navigate).toHaveBeenCalledWith({
			to: "/desktop/game/$packageId/board",
			params: {
				packageId: "package:cheats",
			},
			replace: true,
		});
		expect(state.back).not.toHaveBeenCalled();
	});

	it("retires the Escape binding when the screen unmounts", async () => {
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		await act(async () => root.render(createElement(CheatsScreen)));
		await act(async () => root.unmount());
		const escape = new KeyboardEvent("keydown", {
			key: "Escape",
			cancelable: true,
		});
		await act(async () => window.dispatchEvent(escape));
		expect(escape.defaultPrevented).toBe(false);

		expect(state.navigate).not.toHaveBeenCalled();
		expect(state.back).not.toHaveBeenCalled();
	});
});
