// @vitest-environment jsdom
import { Deferred, Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { EnteredGameBoard } from "~/game-onboarding/ui/EnteredGameBoard";
import type { GameSession } from "~/game-session/type/GameSession";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";

const probes = vi.hoisted(
	(): {
		readyFn?: () => () => void;
		preferences?: GameOnboardingPreferences;
		game?: GameSession;
	} => ({}),
);
vi.mock("~/game-presentation/ui/usePackageGameEngine", () => ({
	usePackageGameEngine: () => {
		if (probes.game === undefined) throw new Error("Missing test Game.");
		return probes.game;
	},
}));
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

it("durably acknowledges only the first ready Board and preserves a manual global reset across remount and restore", async () => {
	const root = createRoot(document.createElement("div"));
	const releaseSave = Deferred.makeUnsafe<void>();
	const saved: StateSchema.Type[] = [];
	let persisted: StateSchema.Type | undefined;
	const config = prepareGameConfigFn(testGameDirectoryConfig);
	const first = await createTestGameSession({
		config,
		startPaused: true,
		tickIntervalMs: 60_000,
		save: {
			intervalMs: 60_000,
			writeFx: (state) =>
				Effect.gen(function* () {
					saved.push(state);
					yield* Deferred.await(releaseSave);
					persisted = state;
				}),
		},
	});
	let restored: GameSession | undefined;
	probes.game = first;
	let seen = false;
	const writeSeenFn = vi.fn((next: boolean) => {
		seen = next;
	});
	probes.preferences = {
		readFx: Effect.die(
			"Board entry must not infer the save's acknowledgement from global preferences.",
		),
		writeFx: (next) => Effect.sync(() => writeSeenFn(next)),
	};
	let cleanupFn: (() => void) | undefined;
	const readyFn = () => {
		if (probes.readyFn === undefined) throw new Error("Missing Board readiness callback.");
		cleanupFn = probes.readyFn();
	};
	try {
		await act(async () => root.render(<EnteredGameBoard />));
		expect(writeSeenFn).not.toHaveBeenCalled();
		expect(saved).toHaveLength(0);
		expect(first.getSnapshotFn().entrySeen).toBe(false);
		await act(async () => readyFn());
		expect(writeSeenFn).toHaveBeenCalledExactlyOnceWith(true);
		expect(first.getSnapshotFn().entrySeen).toBe(true);
		expect(persisted).toBeUndefined();
		await act(async () => {
			cleanupFn?.();
			root.render(null);
		});
		await act(async () => {
			Effect.runSync(Deferred.succeed(releaseSave, undefined));
		});
		await vi.waitFor(() => expect(persisted?.entrySeen).toBe(true));
		expect(saved).toHaveLength(1);
		expect(seen).toBe(true);
		await Effect.runPromise(probes.preferences.writeFx(false));
		await act(async () => root.render(<EnteredGameBoard />));
		await act(async () => readyFn());
		expect(writeSeenFn.mock.calls.map(([next]) => next)).toEqual([
			true,
			false,
		]);
		expect(seen).toBe(false);
		await act(async () => {
			cleanupFn?.();
			root.render(null);
		});
		if (persisted === undefined) throw new Error("Entry acknowledgement was not saved.");
		restored = await createTestGameSession({
			config,
			state: persisted,
			startPaused: true,
			tickIntervalMs: 60_000,
		});
		probes.game = restored;
		await act(async () => root.render(<EnteredGameBoard />));
		await act(async () => readyFn());
		expect(writeSeenFn.mock.calls.map(([next]) => next)).toEqual([
			true,
			false,
		]);
		expect(restored.getSnapshotFn().entrySeen).toBe(true);
		expect(seen).toBe(false);
	} finally {
		Effect.runSync(Deferred.succeed(releaseSave, undefined));
		cleanupFn?.();
		await act(async () => root.unmount());
		await Effect.runPromise(first.disposeWithoutSaveFx);
		if (restored !== undefined) await Effect.runPromise(restored.disposeWithoutSaveFx);
	}
});
