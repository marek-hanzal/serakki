import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, vi } from "vitest";

import { useItemLineWorkController } from "~/item-detail/ui/useItemLineWorkController";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const mocks = vi.hoisted(() => ({
	game: {},
	clearFx: vi.fn(),
	cancelFx: vi.fn(),
}));
export const state = mocks;
vi.mock("~/game-presentation/ui/useGameEngine", () => ({
	useGameEngine: () => mocks.game,
}));
vi.mock("~/item-detail/fx/readItemLineControlEnabledFx", () => ({
	readItemLineControlEnabledFx: () => Effect.succeed(true),
}));
vi.mock("~/line-execution/fx/clearItemJobQueueFx", () => ({
	clearItemJobQueueFx: mocks.clearFx,
}));
vi.mock("~/line-execution/fx/cancelItemJobFx", () => ({
	cancelItemJobFx: mocks.cancelFx,
}));
beforeEach(() => {
	mocks.clearFx.mockReset().mockReturnValue(Effect.void);
	mocks.cancelFx.mockReset().mockReturnValue(Effect.void);
});
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
});
export const base: useItemLineWorkController.Props = {
	ownerItemId: "owner:a",
	executionUid: readLineExecutionUidFn({
		type: "production",
		uid: "production:a",
	}),
	jobId: "first",
	disabled: false,
};
export const runtime = {
	items: [
		{
			id: "owner:a",
			location: {
				scope: "board",
			},
		},
	],
	jobs: [
		{
			id: "first",
			ownerItemId: "owner:a",
			executionUid: readLineExecutionUidFn({
				type: "production",
				uid: "production:a",
			}),
		},
	],
	jobQueue: [
		{
			id: "pending",
			ownerItemId: "owner:a",
			executionUid: readLineExecutionUidFn({
				type: "production",
				uid: "production:a",
			}),
		},
	],
};
export const renderController = async () => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const createGameFn = () => {
		const committedTransitionAtom = Atom.make({
			runtime,
		});
		return {
			committedTransitionAtom,
			getSnapshotFn: vi.fn(() => registry.get(committedTransitionAtom).runtime),
			runFx: (effect: Effect.Effect<void>) => effect,
		};
	};
	const game = createGameFn();
	state.game = game;
	const root = createRoot(document.createElement("div"));
	let output: useItemLineWorkController.Output | undefined;
	const Probe = (props: useItemLineWorkController.Props) => {
		output = useItemLineWorkController(props);
		return null;
	};
	const renderFn = (props = base) =>
		act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<ItemDetailIntentContext.Provider
						value={{
							canSubmitFn: () => true,
						}}
					>
						<Probe {...props} />
					</ItemDetailIntentContext.Provider>
				</RegistryContext.Provider>,
			),
		);
	const unmountFn = () => act(async () => root.render(null));
	cleanups.push(async () => {
		await act(async () => root.unmount());
		registry.dispose();
	});
	await renderFn();
	return {
		game,
		createGameFn,
		renderFn,
		unmountFn,
		publishFn: (next: typeof runtime) =>
			registry.set(game.committedTransitionAtom, {
				runtime: next,
			}),
		readFn: () => {
			if (output === undefined) throw new Error("Missing Work controller.");
			return output;
		},
	};
};
