import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";

import { fixtureFn } from "./itemOutcomeSpace.test/fixture";

it.each([
	0,
	7,
])(
	"uses an occupied authored origin in Space %s while rules retain the physical source",
	(space) => {
		const { config, state } = fixtureFn();
		config.meta.board = {
			width: 9,
			height: 5,
		};
		Object.assign(config.templates![0]!, config.meta.board);
		config.items.warehouse!.merge = [
			{
				action: "space",
				space: 0,
				effect: "keep",
			},
		];
		for (const item of state.items) {
			if (item.id === "first") continue;
			item.itemUid = item.id === "blocker:0" ? "warehouse" : "upgrade";
			item.location = {
				scope: "board",
				space,
				position:
					item.id === "blocker:0"
						? {
								x: 1,
								y: 0,
							}
						: {
								x: 8,
								y: 4,
							},
			};
		}
		const output = config.items.warehouse!.lines[0]!.outcome![0]!.roll[0]!.outcome;
		output.shift();
		const positioned = output[0]!;
		if (positioned.type !== "item") throw new Error("Expected Item outcome");
		positioned.space = space;
		positioned.position = {
			x: 8,
			y: 4,
		};
		positioned.rules = [
			{
				type: "enable",
				when: [
					{
						type: "exists",
						query: {
							distance: "self",
							selector: {
								type: "item",
								itemUid: "warehouse",
							},
						},
					},
				],
			},
		];
		output.unshift({
			type: "space",
			space: 9,
			rules: [],
		});
		const runtime = Effect.runSync(
			Effect.gen(function* () {
				yield* enqueueDefaultLineFx({
					ownerItemId: "first",
				});
				yield* runTickRuntimeByFx({
					elapsedMs: 100,
				});
				return yield* readRuntimeFx();
			}).pipe(
				useGameFx({
					config,
					state,
				}),
			),
		);
		expect(runtime.currentSpace).toBe(9);
		expect(runtime.jobs).toEqual([]);
		expect(runtime.items.find(({ id }) => id === "blocker:2")?.location).toEqual({
			scope: "board",
			space,
			position: {
				x: 8,
				y: 4,
			},
		});
		expect(
			runtime.items
				.filter(({ item }) => item.uid === "token")
				.map(({ location }) => location),
		).toEqual([
			{
				scope: "board",
				space,
				position: {
					x: 8,
					y: 3,
				},
			},
			{
				scope: "board",
				space,
				position: {
					x: 7,
					y: 4,
				},
			},
		]);
	},
);

it("uses ordinary placement when an earlier Template outcome shrinks the target past the authored origin", () => {
	const { config, state } = fixtureFn();
	const room = config.templates![0]!;
	room.width = 9;
	room.height = 5;
	config.start.spaces = [
		{
			space: 7,
			templateUid: room.uid,
		},
	];
	config.templates!.push({
		atmosphereUid: "atmosphere:default",
		uid: "small",
		title: "Small",
		width: 3,
		height: 1,
		board: [],
	});
	state.items = state.items.filter(({ id }) => id === "first");
	const output = config.items.warehouse!.lines[0]!.outcome![0]!.roll[0]!.outcome;
	output.shift();
	const positioned = output[0]!;
	if (positioned.type !== "item") throw new Error("Expected Item outcome");
	positioned.position = {
		x: 8,
		y: 4,
	};
	positioned.quantity = {
		min: 1,
		max: 1,
	};
	output.unshift({
		type: "template",
		templateUid: "small",
		space: 7,
		rules: [],
	});
	const runtime = Effect.runSync(
		Effect.gen(function* () {
			yield* enqueueDefaultLineFx({
				ownerItemId: "first",
			});
			yield* runTickRuntimeByFx({
				elapsedMs: 100,
			});
			return yield* readRuntimeFx();
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
	expect(runtime.jobs).toEqual([]);
	expect(runtime.templateUidBySpace[7]).toBe("small");
	expect(runtime.items.filter(({ item }) => item.uid === "token")).toMatchObject([
		{
			location: {
				scope: "board",
				space: 7,
				position: {
					x: 2,
					y: 0,
				},
			},
		},
	]);
});
