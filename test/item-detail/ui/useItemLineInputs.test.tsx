// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { readItemLineInputsFx } from "~/item-detail-read/fx/readItemLineInputsFx";
import { useItemLineInputs } from "~/item-detail/ui/useItemLineInputs";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import {
	lineRunRuntime,
	lineRunTestConfig,
} from "~test/production-line/support/lineRunTestRuntime";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const state = vi.hoisted(() => ({
	game: {},
}));
vi.mock("~/game-presentation/ui/useGameEngine", () => ({
	useGameEngine: () => state.game,
}));

const base = lineRunRuntime({
	water: 1,
});
const owner = base.items[0];
const water = base.items[1];
const material = owner.item.lines[0].input[0];
const selfUnits: LineSchema.Type["input"][number] = {
	type: "units",
	units: {
		from: "target",
		cost: 1,
	},
	query: {
		distance: "self",
		selector: {
			type: "item",
			itemUid: owner.item.uid,
		},
	},
};
const line: LineSchema.Type = {
	...owner.item.lines[0],
	rules: [],
	input: [
		selfUnits,
		material,
		{
			...selfUnits,
			query: {
				distance: "close",
				selector: {
					type: "item",
					itemUid: "water",
				},
			},
		},
	],
};
const otherLine: LineSchema.Type = {
	...line,
	uid: "line:other",
	input: [
		material,
	],
};
const runtimeFn = (liveLine = line, materialIndex = 1): RuntimeSchema.Type => ({
	...base,
	items: [
		{
			...owner,
			item: {
				...owner.item,
				lines: [
					liveLine,
					otherLine,
				],
			},
		},
		{
			...owner,
			id: "owner:b",
			item: {
				...owner.item,
				lines: [
					line,
					otherLine,
				],
			},
		},
		{
			...water,
			location: {
				scope: "input",
				ownerItemId: owner.id,
				lineUid: line.uid,
				inputIndex: materialIndex,
			},
		},
		...[
			"water:b:1",
			"water:b:2",
		].map((id) => ({
			...water,
			id,
			location: {
				scope: "input" as const,
				ownerItemId: "owner:b",
				lineUid: line.uid,
				inputIndex: 1,
			},
		})),
		{
			...water,
			id: "water:other-line",
			location: {
				scope: "input",
				ownerItemId: "owner:b",
				lineUid: otherLine.uid,
				inputIndex: 0,
			},
		},
	],
});
const config = prepareGameConfigFn(lineRunTestConfig);
const gameFn = (runtime: RuntimeSchema.Type) => ({
	committedTransitionAtom: Atom.make({
		runtime,
	}),
	readFn: <Value, Error>(effect: Effect.Effect<Value, Error, GameConfigFx>) =>
		Effect.runSyncExit(effect.pipe(Effect.provideService(GameConfigFx, config))),
});

it("follows canonical slot layout and retires old owner, line and Game projections", async () => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const firstGame = gameFn(runtimeFn());
	state.game = firstGame;
	const root = createRoot(document.createElement("div"));
	let displayed: readonly readItemLineInputsFx.Input[] = [];
	const Probe = (props: useItemLineInputs.Props) => {
		displayed = useItemLineInputs(props);
		return null;
	};
	const renderFn = (props: useItemLineInputs.Props) =>
		act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<Probe {...props} />
				</RegistryContext.Provider>,
			),
		);
	try {
		await renderFn({
			ownerItemId: owner.id,
			line,
		});
		expect(displayed.map((input) => input.inputIndex)).toEqual([
			1,
			2,
		]);
		expect(displayed[0].filled).toBe(1);

		// The rendered Line wrapper stays old while the canonical owner changes its slot order.
		await act(async () =>
			registry.set(firstGame.committedTransitionAtom, {
				runtime: runtimeFn(
					{
						...line,
						input: [
							material,
							selfUnits,
							line.input[2],
						],
					},
					0,
				),
			}),
		);
		expect(displayed.map((input) => input.inputIndex)).toEqual([
			0,
			2,
		]);
		expect(displayed[0].filled).toBe(1);

		await renderFn({
			ownerItemId: "owner:b",
			line,
		});
		expect(displayed.map((input) => input.inputIndex)).toEqual([
			1,
			2,
		]);
		expect(displayed[0].filled).toBe(2);
		await renderFn({
			ownerItemId: "owner:b",
			line: otherLine,
		});
		expect(displayed.map((input) => input.inputIndex)).toEqual([
			0,
		]);
		expect(displayed[0].filled).toBe(1);

		const replacement = gameFn({
			...runtimeFn(),
			items: [],
		});
		state.game = replacement;
		await renderFn({
			ownerItemId: "owner:b",
			line: otherLine,
		});
		expect(displayed[0].filled).toBe(0);
		await act(async () =>
			registry.set(firstGame.committedTransitionAtom, {
				runtime: runtimeFn(),
			}),
		);
		expect(displayed[0].filled).toBe(0);
		await act(async () =>
			registry.set(replacement.committedTransitionAtom, {
				runtime: runtimeFn(),
			}),
		);
		expect(displayed[0].filled).toBe(1);

		await renderFn({
			line,
		});
		expect(displayed.map((input) => input.inputIndex)).toEqual([
			1,
			2,
		]);
		expect(displayed.every((input) => input.filled === 0)).toBe(true);
	} finally {
		await act(async () => root.unmount());
		registry.dispose();
	}
});
