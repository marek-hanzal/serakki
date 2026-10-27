// @vitest-environment jsdom
import { Deferred, Effect, Exit, type Scope } from "effect";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import type { GameEntry } from "~/game-onboarding/type/GameEntry";
import { useGameEntryController } from "~/game-onboarding/ui/useGameEntryController";

const probes = vi.hoisted(() => ({
	prepareFx: vi.fn<(packageId: string) => Effect.Effect<GameEntry, unknown, Scope.Scope>>(),
	markSeenFn: vi.fn(),
	seen: false,
}));
vi.mock("~/game-onboarding/fx/prepareGameEntryFx", () => ({
	prepareGameEntryFx: (packageId: string) => probes.prepareFx(packageId),
}));
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runPromiseExit: (
			effect: Effect.Effect<unknown, unknown, GameOnboardingPreferences>,
			options?: Effect.RunOptions,
		) =>
			Effect.runPromiseExit(
				effect.pipe(
					Effect.provideService(GameOnboardingPreferences, {
						readFx: Effect.sync(() => probes.seen),
						markSeenFx: Effect.sync(() => {
							probes.markSeenFn();
							probes.seen = true;
						}),
					}),
				),
				options,
			),
	},
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const entryFn = (tutorialSeen: boolean, introduction = "An authored letter."): GameEntry => ({
	tutorialSeen,
	resolveResourceFn: () => undefined,
	config: prepareGameConfigFn({
		meta: {
			id: "entry",
			title: "Entry",
			introduction,
			board: {
				width: 1,
				height: 1,
			},
		},
		resources: {
			hero: "hero",
		},
		cursors: {},
		items: {},
		start: {
			currentSpace: 0,
			spaces: [],
		},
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
const renderFn = (
	packageId: string,
	onEnterFn: () => Promise<void>,
	onReturnFn: () => Promise<void> = noReturnFn,
) =>
	act(async () =>
		root.render(
			<Probe
				packageId={packageId}
				onEnterFn={onEnterFn}
				onReturnFn={onReturnFn}
			/>,
		),
	);
const readyFn = () => {
	const state = controllerFn().state;
	if (state.kind !== "ready") throw new Error("Expected prepared welcome.");
	return state;
};

beforeEach(() => {
	root = createRoot(document.createElement("div"));
	latest = undefined;
	probes.seen = false;
	probes.markSeenFn.mockReset();
	probes.prepareFx.mockReset().mockImplementation(() => Effect.succeed(entryFn(probes.seen)));
});
afterEach(() => act(async () => root.unmount()));

it("keeps the actual Game unopened, remembers only Skip, and still shows the letter on reentry", async () => {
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
	expect(probes.markSeenFn).toHaveBeenCalledOnce();
	expect(readyFn().page).toBe("letter");
	expect(enterFn).not.toHaveBeenCalled();
	await act(async () => root.render(null));
	await renderFn("another-pack", enterFn);
	expect(readyFn().page).toBe("letter");
	expect(enterFn).not.toHaveBeenCalled();
	expect(probes.markSeenFn).toHaveBeenCalledOnce();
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
	expect(readyFn().pending).toBe(true);
	expect(probes.markSeenFn).not.toHaveBeenCalled();
	await act(async () => entering.resolve());
	await act(async () => controllerFn().nextFn());
	expect(enterFn).toHaveBeenCalledOnce();
});

it("completes the last practice page before entering a pack without an authored letter", async () => {
	probes.prepareFx.mockImplementation(() => Effect.succeed(entryFn(probes.seen, "  ")));
	const enterFn = vi.fn(async () => {});
	await renderFn("pack", enterFn);
	for (let page = 0; page < 3; page += 1) {
		expect(readyFn().page).toBe(page);
		await act(async () => controllerFn().nextFn());
	}
	expect(enterFn).not.toHaveBeenCalled();
	expect(probes.markSeenFn).not.toHaveBeenCalled();
	await act(async () => controllerFn().nextFn());
	expect(enterFn).toHaveBeenCalledOnce();
	expect(probes.markSeenFn).toHaveBeenCalledOnce();
	await act(async () => root.render(null));
	await renderFn("pack", enterFn);
	expect(enterFn).toHaveBeenCalledTimes(2);
	expect(controllerFn().state.kind).toBe("loading");
	expect(probes.markSeenFn).toHaveBeenCalledOnce();
});

it.each([
	"success",
	"failure",
] as const)(
	"retires pending preparation and ignores its late %s after package replacement",
	async (outcome) => {
		const preparation = Deferred.makeUnsafe<GameEntry, unknown>();
		const releasedFn = vi.fn();
		const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
		probes.prepareFx.mockImplementationOnce(() =>
			Effect.gen(function* () {
				yield* Effect.addFinalizer(() => Effect.sync(releasedFn));
				return yield* Effect.uninterruptible(Deferred.await(preparation));
			}),
		);
		const oldEnterFn = vi.fn(async () => {});
		const currentEnterFn = vi.fn(async () => {});
		try {
			await renderFn("old", oldEnterFn);
			expect(controllerFn().state.kind).toBe("loading");
			if (outcome === "failure") await act(async () => root.render(null));
			await renderFn("current", currentEnterFn);
			const successor = readyFn();
			expect(releasedFn).not.toHaveBeenCalled();
			await act(async () => {
				Effect.runSync(
					Deferred.done(
						preparation,
						outcome === "success"
							? Exit.succeed(entryFn(true))
							: Exit.fail(new Error("Retired preparation failed.")),
					),
				);
			});
			expect(releasedFn).toHaveBeenCalledOnce();
			expect(readyFn()).toBe(successor);
			expect(oldEnterFn).not.toHaveBeenCalled();
			expect(currentEnterFn).not.toHaveBeenCalled();
			expect(probes.markSeenFn).not.toHaveBeenCalled();
		} finally {
			consoleError.mockRestore();
		}
	},
);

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
