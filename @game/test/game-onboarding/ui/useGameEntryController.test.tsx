// long-file: 365 lines; useGameEntryController scenarios sharing one mocked runtime and preferences, a held view transition, the entry config and one lease-rendering harness tied to the per-test root.
// @vitest-environment jsdom
import { Effect, Exit, Scope } from "effect";
import { createRouteLeaseFx } from "~/routing/fx/createRouteLeaseFx";
import type { RouteLease } from "~/routing/type/RouteLease";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { PlayerPreferences } from "~/settings/service/PlayerPreferences";
import { TestPlayerPreferences } from "~test/support/TestPlayerPreferences";
import type { GameEntry } from "~/game-onboarding/type/GameEntry";
import { useGameEntryController } from "~/game-onboarding/ui/useGameEntryController";

const probes = vi.hoisted(() => ({
	prepareFx: vi.fn<(packageId: string) => Effect.Effect<GameEntry, unknown, Scope.Scope>>(),
	markSeenFn: vi.fn(),
	seen: false,
	failWrite: false,
}));
vi.mock("~/game-onboarding/fx/prepareGameEntryFx", () => ({
	prepareGameEntryFx: (packageId: string) => probes.prepareFx(packageId),
}));
vi.mock("~/renderer/service/RendererRuntime", () => ({
	RendererRuntime: {
		runSync: Effect.runSync,
		runPromiseExit: (
			effect: Effect.Effect<unknown, unknown, PlayerPreferences>,
			options?: Effect.RunOptions,
		) =>
			Effect.runPromiseExit(
				effect.pipe(
					Effect.provideService(PlayerPreferences, {
						readFx: Effect.sync(() => ({
							...TestPlayerPreferences,
							tutorialSeen: probes.seen,
						})),
						updateFx: () =>
							Effect.suspend(() => {
								probes.markSeenFn();
								if (probes.failWrite)
									return Effect.fail(new Error("Preferences unavailable"));
								probes.seen = true;
								return Effect.void;
							}),
					}),
				),
				options,
			),
	},
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const originalStartViewTransition = Object.getOwnPropertyDescriptor(
	document,
	"startViewTransition",
);

const holdFirstTransitionFn = () => {
	const finished = Promise.withResolvers<void>();
	const updated = Promise.withResolvers<void>();
	const skippedFn = vi.fn();
	let updateFirstFn = async () => {};
	let first = true;
	const startFn: Document["startViewTransition"] = (options) => {
		const updateFn = typeof options === "function" ? options : options?.update;
		if (first) {
			first = false;
			updateFirstFn = async () => {
				await updateFn?.();
				updated.resolve();
			};
			return {
				finished: finished.promise,
				ready: updated.promise,
				updateCallbackDone: updated.promise,
				skipTransition: skippedFn,
				types: new Set<string>(),
			} satisfies ViewTransition;
		}
		const completion = Promise.resolve().then(() => updateFn?.());
		return {
			finished: completion,
			ready: completion,
			updateCallbackDone: completion,
			skipTransition: () => {},
			types: new Set<string>(),
		} satisfies ViewTransition;
	};
	Object.defineProperty(document, "startViewTransition", {
		configurable: true,
		value: startFn,
	});
	vi.spyOn(document, "hidden", "get").mockReturnValue(false);
	return {
		updateFn: () => updateFirstFn(),
		finishFn: () => finished.resolve(),
		skippedFn,
	};
};

const entryFn = (tutorialSeen: boolean, introduction = "An authored letter."): GameEntry => ({
	tutorialSeen,
	hasLetter: introduction.trim().length > 0,
	resolveResourceFn: () => undefined,
	config: prepareGameConfigFn({
		groups: [],
		counters: [],
		meta: {
			id: "entry",
			title: "Entry",
			introduction,
			defaultSpaceSize: {
				width: 1,
				height: 1,
			},
		},
		resources: {},
		materials: [],
		atmospheres: [
			{
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
				uid: 21,
				title: "Default",
			},
		],
		items: {},
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: 11,
			initialSpaceUids: [
				11,
			],
		},
		spaces: [
			{
				uid: 11,
				title: "home",
				width: 1,
				height: 1,
				atmosphereUid: 21,
				mask: [],
				board: [],
			},
		],
	}),
});
let root: Root;
let latest: useGameEntryController.Output | undefined;
const Probe = (props: useGameEntryController.Props) => {
	latest = useGameEntryController(props);
	return null;
};
const controllerFn = () => {
	if (latest === undefined) throw new Error("Expected the mounted entry controller.");
	return latest;
};
const noReturnFn = async () => {};
const scopes: Scope.Closeable[] = [];
const leases = new Map<string, RouteLease<GameEntry>>();
const renderFn = async (
	packageId: string,
	onEnterFn: () => Promise<void>,
	onReturnFn: () => Promise<void> = noReturnFn,
) => {
	const scope = Effect.runSync(Scope.make());
	scopes.push(scope);
	const lease = await Effect.runPromise(
		createRouteLeaseFx(probes.prepareFx(packageId)).pipe(Scope.provide(scope)),
	);
	leases.set(packageId, lease);
	await act(async () =>
		root.render(
			<Probe
				key={packageId}
				entryLease={lease}
				readAdmittedFn={() => true}
				onEnterFn={onEnterFn}
				onReturnFn={onReturnFn}
			/>,
		),
	);
};
const readyFn = () => {
	const state = controllerFn().state;
	if (state.kind !== "ready") throw new Error("Expected prepared welcome.");
	return state;
};

beforeEach(() => {
	root = createRoot(document.createElement("div"));
	latest = undefined;
	probes.seen = false;
	probes.failWrite = false;
	probes.markSeenFn.mockReset();
	probes.prepareFx.mockReset().mockImplementation(() => Effect.succeed(entryFn(probes.seen)));
});
afterEach(async () => {
	await act(async () => root.unmount());
	for (const scope of scopes.splice(0)) await Effect.runPromise(Scope.close(scope, Exit.void));
	leases.clear();
	if (originalStartViewTransition === undefined)
		Reflect.deleteProperty(document, "startViewTransition");
	else Object.defineProperty(document, "startViewTransition", originalStartViewTransition);
	vi.restoreAllMocks();
});

it("keeps tutorial completion uncommitted through Skip, the letter and Main Menu", async () => {
	const enterFn = vi.fn(async () => {});
	const leaving = Promise.withResolvers<void>();
	const returnFn = vi.fn(() => leaving.promise);
	await renderFn("pack", enterFn, returnFn);
	expect(readyFn().page).toBe(0);
	await act(async () => {});
	expect(enterFn).not.toHaveBeenCalled();
	expect(probes.markSeenFn).not.toHaveBeenCalled();
	const beforeReturn = controllerFn();
	await act(async () => {
		beforeReturn.returnFn();
		beforeReturn.returnFn();
		beforeReturn.nextFn();
		beforeReturn.skipFn();
	});
	expect(returnFn).toHaveBeenCalledOnce();
	expect(readyFn()).toMatchObject({
		page: 0,
		pending: true,
	});
	expect(enterFn).not.toHaveBeenCalled();
	expect(probes.markSeenFn).not.toHaveBeenCalled();
	await act(async () => root.render(null));
	await act(async () => leaving.resolve());
	expect(probes.seen).toBe(false);
	await renderFn("pack", enterFn);
	await act(async () => controllerFn().skipFn());
	expect(probes.markSeenFn).not.toHaveBeenCalled();
	expect(readyFn().page).toBe("letter");
	expect(enterFn).not.toHaveBeenCalled();
	await act(async () => controllerFn().returnFn());
	await act(async () => root.render(null));
	await renderFn("another-pack", enterFn);
	expect(readyFn().page).toBe(0);
	expect(enterFn).not.toHaveBeenCalled();
	expect(probes.markSeenFn).not.toHaveBeenCalled();
	probes.seen = true;
	await act(async () => root.render(null));
	await renderFn("pack", enterFn);
	expect(readyFn().page).toBe("letter");
});

it("admits one Enter from same-turn callbacks and keeps admission closed until its host settles", async () => {
	probes.seen = true;
	const entering = Promise.withResolvers<void>();
	const enterFn = vi.fn(() => entering.promise);
	const returnFn = vi.fn(async () => {});
	await renderFn("pack", enterFn, returnFn);
	const beforeEnter = controllerFn();
	await act(async () => {
		beforeEnter.nextFn();
		beforeEnter.nextFn();
		beforeEnter.returnFn();
	});
	expect(enterFn).toHaveBeenCalledOnce();
	expect(returnFn).not.toHaveBeenCalled();
	expect(readyFn().page).toBe("letter");
	expect(readyFn().pending).toBe(true);
	expect(probes.markSeenFn).not.toHaveBeenCalled();
	await act(async () => entering.resolve());
	await act(async () => controllerFn().nextFn());
	expect(enterFn).toHaveBeenCalledOnce();
	await renderFn("successor", enterFn);
	const successor = readyFn();
	await act(async () => {
		beforeEnter.nextFn();
		beforeEnter.returnFn();
	});
	expect(readyFn()).toBe(successor);
	expect(enterFn).toHaveBeenCalledOnce();
});

it("shows the last tutorial page before entering a pack without an authored letter and completes the tutorial on Enter or Skip", async () => {
	probes.prepareFx.mockImplementation(() => Effect.succeed(entryFn(probes.seen, "  ")));
	const enterFn = vi.fn(async () => {});
	await renderFn("pack", enterFn);
	for (let page = 0; page < 2; page += 1) {
		expect(readyFn().page).toBe(page);
		await act(async () => controllerFn().nextFn());
	}
	expect(readyFn().page).toBe(2);
	await act(async () => controllerFn().previousFn());
	expect(readyFn().page).toBe(1);
	await act(async () => controllerFn().nextFn());
	expect(readyFn().page).toBe(2);
	expect(enterFn).not.toHaveBeenCalled();
	expect(probes.markSeenFn).not.toHaveBeenCalled();
	await act(async () => controllerFn().nextFn());
	expect(enterFn).toHaveBeenCalledOnce();
	expect(probes.markSeenFn).toHaveBeenCalledOnce();
	expect(probes.seen).toBe(true);
	probes.seen = false;
	await act(async () => root.render(null));
	await renderFn("skipped-pack", enterFn);
	expect(readyFn().page).toBe(0);
	await act(async () => controllerFn().skipFn());
	expect(enterFn).toHaveBeenCalledTimes(2);
	expect(probes.markSeenFn).toHaveBeenCalledTimes(2);
	expect(probes.seen).toBe(true);
});

it("enters the world when the tutorial completion write fails", async () => {
	probes.failWrite = true;
	const enterFn = vi.fn(async () => {});
	await renderFn("pack", enterFn);
	await act(async () => controllerFn().skipFn());
	expect(readyFn().page).toBe("letter");
	await act(async () => controllerFn().nextFn());
	expect(probes.markSeenFn).toHaveBeenCalledOnce();
	expect(enterFn).toHaveBeenCalledOnce();
	expect(probes.seen).toBe(false);
});

it("replaces the exact lease and rejects a delayed page transition from its retired owner", async () => {
	await renderFn("pack", async () => {});
	const transition = holdFirstTransitionFn();
	const retired = controllerFn();
	await act(async () => retired.nextFn());
	probes.seen = true;
	const enterFn = vi.fn(async () => {});
	await renderFn("pack", enterFn);
	const successor = readyFn();
	expect(successor.page).toBe("letter");
	expect(transition.skippedFn).toHaveBeenCalledOnce();
	await act(async () => {
		await transition.updateFn();
		transition.finishFn();
		retired.nextFn();
		retired.returnFn();
	});
	expect(readyFn()).toBe(successor);
	expect(enterFn).not.toHaveBeenCalled();
});

it("rejects retired ready callbacks instead of admitting their old pack through a successor", async () => {
	probes.seen = true;
	const oldEnterFn = vi.fn(async () => {});
	const currentEnterFn = vi.fn(async () => {});
	const oldReturnFn = vi.fn(async () => {});
	await renderFn("old", oldEnterFn, oldReturnFn);
	const retired = controllerFn();
	await renderFn("current", currentEnterFn);
	const successor = readyFn();
	await act(async () => {
		retired.nextFn();
		retired.skipFn();
		retired.previousFn();
		retired.returnFn();
	});
	expect(oldEnterFn).not.toHaveBeenCalled();
	expect(currentEnterFn).not.toHaveBeenCalled();
	expect(oldReturnFn).not.toHaveBeenCalled();
	expect(probes.markSeenFn).not.toHaveBeenCalled();
	expect(readyFn()).toBe(successor);
});
