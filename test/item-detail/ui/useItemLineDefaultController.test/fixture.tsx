import {
	constantLineConditions,
	constantProductionConditions,
} from "~test/condition/support/constantConditions";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, vi } from "vitest";

import { useItemLineDefaultController } from "~/item-detail/ui/useItemLineDefaultController";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const mocks = vi.hoisted(() => ({
	game: {},
	selectFx: vi.fn(),
}));
export const state = mocks;
vi.mock("~/game-presentation/ui/useGameEngine", () => ({
	useGameEngine: () => mocks.game,
}));
vi.mock("~/item-detail/fx/readItemLineControlEnabledFx", () => ({
	readItemLineControlEnabledFx: () => Effect.succeed(true),
}));
vi.mock("~/production-job/fx/setLineSelectionFx", () => ({
	setLineSelectionFx: mocks.selectFx,
}));
beforeEach(() => {
	mocks.selectFx.mockReset().mockReturnValue(Effect.void);
});
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
});
export const base: useItemLineDefaultController.Props = {
	ownerItemId: "owner:a",
	productionUid: "production:a",
	executionUid: readItemLineUseUidFn({
		type: "production",
		uid: "production:a",
	}),
	authoredDefault: true,
	disabled: false,
};
export const runtime = {
	items: [
		{
			id: "owner:a",
			location: {
				scope: "board",
			},
			item: ItemSchema.parse({
				uid: "owner-definition",
				title: "Owner",
				progress: "default",
				ui: "production",
				trigger: "open",
				artwork: {
					materialUid: "owner-artwork",
					scale: 1,
				},
				lines: [
					{
						...constantLineConditions,
						uid: "line:a",
						title: "A",
						input: [],
					},
					{
						...constantLineConditions,
						uid: "line:b",
						title: "B",
						input: [],
					},
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							...constantProductionConditions,
							uid: "production:a",
							lineUid: "line:a",
							runtimeMs: 100,
							default: true,
						},
						{
							...constantProductionConditions,
							uid: "production:b",
							lineUid: "line:b",
							runtimeMs: 100,
							default: false,
						},
					],
				},
			}),
		},
	],
	jobQueue: [
		{
			ownerItemId: "owner:a",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "production:a",
			}),
			id: "full",
		},
	],
	defaultProductionByOwnerItemId: {},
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
			runFx: vi.fn((effect: Effect.Effect<void>) => effect),
		};
	};
	const game = createGameFn();
	state.game = game;
	const root = createRoot(document.createElement("div"));
	let output: useItemLineDefaultController.Output | undefined;
	const Probe = (props: useItemLineDefaultController.Props) => {
		output = useItemLineDefaultController(props);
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
			if (output === undefined) throw new Error("Missing Default controller.");
			return output;
		},
	};
};
