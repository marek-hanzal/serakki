// @vitest-environment jsdom
import { Deferred, Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { EnteredGameBoard } from "~/game-onboarding/ui/EnteredGameBoard";

const probes = vi.hoisted(
	(): {
		readyFn?: () => () => void;
		preferences?: GameOnboardingPreferences;
	} => ({}),
);
vi.mock("~/game-shell/ui/PlayableBoard", () => ({
	PlayableBoard: ({
		onBoardRuntimeReadyFn,
	}: {
		readonly onBoardRuntimeReadyFn: () => () => void;
	}) => {
		probes.readyFn = onBoardRuntimeReadyFn;
		return null;
	},
}));
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runPromiseExit: (
			effect: Effect.Effect<void, unknown, GameOnboardingPreferences>,
			options?: Effect.RunOptions,
		) => {
			if (probes.preferences === undefined) throw new Error("Missing test preferences.");
			return Effect.runPromiseExit(
				effect.pipe(Effect.provideService(GameOnboardingPreferences, probes.preferences)),
				options,
			);
		},
	},
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("acknowledges only a ready player Board and retires a pending receipt before preference admission", async () => {
	const root = createRoot(document.createElement("div"));
	const delayedRead = Deferred.makeUnsafe<boolean>();
	let seen = false;
	const markSeenFn = vi.fn(() => {
		seen = true;
	});
	probes.preferences = {
		readFx: Deferred.await(delayedRead),
		markSeenFx: Effect.sync(markSeenFn),
	};
	let cleanupFn: (() => void) | undefined;
	const readyFn = () => {
		if (probes.readyFn === undefined) throw new Error("Missing Board readiness callback.");
		cleanupFn = probes.readyFn();
	};
	try {
		await act(async () => root.render(<EnteredGameBoard />));
		expect(markSeenFn).not.toHaveBeenCalled();
		await act(async () => readyFn());
		expect(markSeenFn).not.toHaveBeenCalled();
		await act(async () => {
			cleanupFn?.();
			root.render(null);
		});
		await act(async () => {
			Effect.runSync(Deferred.succeed(delayedRead, false));
		});
		expect(markSeenFn).not.toHaveBeenCalled();
		expect(seen).toBe(false);
		probes.preferences = {
			readFx: Effect.sync(() => seen),
			markSeenFx: Effect.sync(markSeenFn),
		};
		await act(async () => root.render(<EnteredGameBoard />));
		expect(markSeenFn).not.toHaveBeenCalled();
		await act(async () => readyFn());
		expect(markSeenFn).toHaveBeenCalledOnce();
		expect(seen).toBe(true);
		await act(async () => {
			cleanupFn?.();
			root.render(null);
		});
		await act(async () => root.render(<EnteredGameBoard />));
		await act(async () => readyFn());
		expect(markSeenFn).toHaveBeenCalledOnce();
	} finally {
		cleanupFn?.();
		await act(async () => root.unmount());
	}
});
