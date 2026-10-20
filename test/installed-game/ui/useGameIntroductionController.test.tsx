// @vitest-environment jsdom
import { act, useLayoutEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Cause, Deferred, Effect, Exit } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { type PackageGameEngine } from "~/installed-game/type/PackageGameEngine";
import { useGameIntroductionController } from "~/installed-game/ui/useGameIntroductionController";

vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runPromiseExit: (effect: Effect.Effect<void, unknown>) => Effect.runPromiseExit(effect),
	},
}));

type IntroductionGame = Pick<PackageGameEngine, "introduction" | "reportCriticalFailureFn">;

const createGameFn = (content: string) => {
	const outcome = Deferred.makeUnsafe<void, unknown>();
	const startedFn = vi.fn();
	const settledFn = vi.fn();
	let acknowledged = false;
	const game = {
		introduction: {
			readFn: () => (acknowledged ? undefined : content),
			continueFx: Effect.gen(function* () {
				startedFn();
				yield* Deferred.await(outcome);
				acknowledged = true;
			}).pipe(Effect.ensuring(Effect.sync(settledFn))),
		},
		reportCriticalFailureFn: vi.fn(),
	} satisfies IntroductionGame;
	return {
		game,
		startedFn,
		settledFn,
		finishFn: (exit: Exit.Exit<void, unknown> = Exit.void) =>
			Effect.runSync(Deferred.done(outcome, exit)),
	};
};

let host: HTMLDivElement;
let root: Root;
let controller: useGameIntroductionController.Output;
const Probe = ({ game }: { readonly game: IntroductionGame }) => {
	controller = useGameIntroductionController({
		game,
	});
	return null;
};
const renderFn = (game: IntroductionGame) => act(async () => root.render(<Probe game={game} />));

beforeEach(() => {
	host = document.createElement("div");
	root = createRoot(host);
});
afterEach(() => act(async () => root.unmount()));

it("admits only one Continue from same-turn callbacks and releases admission after settlement", async () => {
	const first = createGameFn("First");
	await renderFn(first.game);
	const beforeClick = controller;
	await act(async () => {
		beforeClick.continueFn();
		beforeClick.continueFn();
	});
	expect(first.startedFn).toHaveBeenCalledTimes(1);
	expect(controller.pending).toBe(true);
	await act(async () => {
		first.finishFn();
	});
	expect(controller.pending).toBe(false);
	expect(controller.content).toBeUndefined();
	await act(async () => controller.continueFn());
	expect(first.startedFn).toHaveBeenCalledTimes(1);
});

it.each([
	"success",
	"failure",
] as const)(
	"isolates a retired Game's late %s from the successor's pending command and stale callbacks",
	async (outcome) => {
		const first = createGameFn("First");
		const second = createGameFn("Second");
		await renderFn(first.game);
		const retired = controller;
		await act(async () => retired.continueFn());
		await renderFn(second.game);
		expect(controller.pending).toBe(false);
		expect(controller.content).toBe("Second");
		await act(async () => controller.continueFn());
		expect(second.startedFn).toHaveBeenCalledTimes(1);
		await act(async () => {
			first.finishFn(outcome === "success" ? Exit.void : Exit.fail(new Error("Old Game")));
		});
		expect(controller.pending).toBe(true);
		expect(controller.content).toBe("Second");
		expect(first.game.reportCriticalFailureFn).not.toHaveBeenCalled();
		expect(second.game.reportCriticalFailureFn).not.toHaveBeenCalled();
		await act(async () => retired.continueFn());
		expect(first.startedFn).toHaveBeenCalledTimes(1);
		await act(async () => {
			second.finishFn();
		});
		expect(controller.pending).toBe(false);
		expect(controller.content).toBeUndefined();
	},
);

it("lets an accepted Continue finish after unmount without publishing a retired failure", async () => {
	const first = createGameFn("First");
	await renderFn(first.game);
	await act(async () => controller.continueFn());
	await act(async () => root.render(null));
	expect(first.settledFn).not.toHaveBeenCalled();
	await act(async () => {
		first.finishFn(Exit.fail(new Error("Retired")));
	});
	expect(first.settledFn).toHaveBeenCalledTimes(1);
	expect(first.game.reportCriticalFailureFn).not.toHaveBeenCalled();
});

it("reports the exact composite Cause only to the current Game", async () => {
	const first = createGameFn("First");
	const cause = Cause.combine(Cause.fail(new Error("Save failed")), Cause.die("Start defect"));
	await renderFn(first.game);
	await act(async () => controller.continueFn());
	await act(async () => {
		first.finishFn(Exit.failCause(cause));
	});
	expect(controller.pending).toBe(false);
	expect(first.game.reportCriticalFailureFn).toHaveBeenCalledExactlyOnceWith(
		"game-runtime",
		cause,
	);
});

it("releases interrupted UI admission without manufacturing a critical Game failure", async () => {
	const first = createGameFn("First");
	await renderFn(first.game);
	await act(async () => controller.continueFn());
	await act(async () => {
		first.finishFn(Exit.failCause(Cause.interrupt()));
	});
	expect(controller.pending).toBe(false);
	expect(first.game.reportCriticalFailureFn).not.toHaveBeenCalled();
});

it("projects admission that changes between initial render and passive subscription", async () => {
	const first = createGameFn("First");
	const CommitProbe = () => {
		controller = useGameIntroductionController({
			game: first.game,
		});
		useLayoutEffect(() => {
			controller.continueFn();
		}, []);
		return null;
	};
	await act(async () => root.render(<CommitProbe />));
	expect(first.startedFn).toHaveBeenCalledTimes(1);
	expect(controller.pending).toBe(true);
	await act(async () => {
		first.finishFn();
	});
	expect(controller.pending).toBe(false);
	expect(controller.content).toBeUndefined();
});
