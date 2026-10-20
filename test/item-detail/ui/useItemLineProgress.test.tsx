// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { useItemLineCountdown } from "~/item-detail/ui/useItemLineCountdown";
import { useItemLineProgress } from "~/item-detail/ui/useItemLineProgress";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const state = vi.hoisted(() => ({
	game: {},
}));
vi.mock("~/game-presentation/ui/useGameEngine", () => ({
	useGameEngine: () => state.game,
}));

// These read-only hooks consume only work; no command or Runtime transaction is mocked.
type Work = Pick<RuntimeSchema.Type, "jobs" | "jobQueue">;
const first = {
	id: "first",
	ownerItemId: "owner:a",
	lineUid: "line:a",
	durationMs: 10_000,
	remainingMs: 7_500,
};
const foreign = {
	...first,
	id: "foreign",
	ownerItemId: "owner:b",
	remainingMs: 2_000,
};
const initial: Work = {
	jobs: [
		first,
		foreign,
	],
	jobQueue: [
		{
			id: "foreign-owner",
			ownerItemId: "owner:b",
			lineUid: "line:a",
		},
		{
			id: "foreign-line",
			ownerItemId: "owner:a",
			lineUid: "line:b",
		},
	],
};
const createGameFn = (runtime: Work) => ({
	committedTransitionAtom: Atom.make({
		runtime,
	}),
});
const base = {
	ownerItemId: "owner:a",
	lineUid: "line:a",
	jobId: "first",
};

it("follows live line work but pins countdown to the displayed job across replacement and Game changes", async () => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const oldGame = createGameFn(initial);
	state.game = oldGame;
	const root = createRoot(document.createElement("div"));
	let feedback: {
		progress: number | undefined;
		queued: boolean;
	} = {
		progress: undefined,
		queued: false,
	};
	let countdown = "";
	const Probe = (
		props: useItemLineProgress.Props & {
			jobId?: string;
		},
	) => {
		feedback = useItemLineProgress(props);
		countdown = useItemLineCountdown(props.jobId);
		return null;
	};
	const renderFn = (
		props: useItemLineProgress.Props & {
			jobId?: string;
		} = base,
	) =>
		act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<Probe {...props} />
				</RegistryContext.Provider>,
			),
		);
	try {
		await renderFn();
		expect(feedback).toEqual({
			progress: 0.25,
			queued: false,
		});
		expect(countdown).toBe("7.5 s");

		const queued: Work = {
			jobs: [
				{
					...first,
					remainingMs: 5_000,
				},
				foreign,
			],
			jobQueue: [
				...initial.jobQueue,
				{
					id: "own",
					ownerItemId: "owner:a",
					lineUid: "line:a",
				},
			],
		};
		await act(async () =>
			registry.set(oldGame.committedTransitionAtom, {
				runtime: queued,
			}),
		);
		expect(feedback).toEqual({
			progress: 0.5,
			queued: true,
		});
		expect(countdown).toBe("5.0 s");

		const replacement: Work = {
			...queued,
			jobs: [
				{
					...first,
					id: "next",
					remainingMs: 2_500,
				},
				foreign,
			],
		};
		await act(async () =>
			registry.set(oldGame.committedTransitionAtom, {
				runtime: replacement,
			}),
		);
		expect(feedback).toEqual({
			progress: 0.75,
			queued: true,
		});
		expect(countdown).toBe("0.0 s");
		await renderFn({
			...base,
			jobId: "next",
		});
		expect(countdown).toBe("2.5 s");

		await renderFn({
			...base,
			ownerItemId: "owner:b",
			jobId: "foreign",
		});
		expect(feedback).toEqual({
			progress: 0.8,
			queued: true,
		});
		expect(countdown).toBe("2.0 s");
		await renderFn({
			...base,
			lineUid: "line:b",
			jobId: undefined,
		});
		expect(feedback).toEqual({
			progress: undefined,
			queued: true,
		});
		expect(countdown).toBe("0.0 s");

		const newGame = createGameFn({
			jobs: [
				first,
			],
			jobQueue: [],
		});
		state.game = newGame;
		await renderFn();
		expect(feedback).toEqual({
			progress: 0.25,
			queued: false,
		});
		expect(countdown).toBe("7.5 s");
		await act(async () =>
			registry.set(oldGame.committedTransitionAtom, {
				runtime: queued,
			}),
		);
		expect(feedback).toEqual({
			progress: 0.25,
			queued: false,
		});
		expect(countdown).toBe("7.5 s");
		await act(async () =>
			registry.set(newGame.committedTransitionAtom, {
				runtime: {
					jobs: [
						{
							...first,
							remainingMs: 5_000,
						},
					],
					jobQueue: [],
				},
			}),
		);
		expect(feedback).toEqual({
			progress: 0.5,
			queued: false,
		});
		expect(countdown).toBe("5.0 s");
	} finally {
		await act(async () => root.unmount());
		registry.dispose();
	}
});
