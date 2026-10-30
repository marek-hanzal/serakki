import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";

import { fixtureFn } from "./itemOutcomeSpace.test/fixture";

it.each([
	"home",
	"room",
])(
	"uses an occupied authored origin in Space %s while rules retain the physical source",
	(spaceUid) => {
		const space = readSpaceInstanceIdFn({
			spaceUid,
		});
		const { config, state } = fixtureFn();
		config.meta.board = {
			width: 9,
			height: 5,
		};
		for (const space of config.spaces) Object.assign(space, config.meta.board);
		Object.assign(config.spaces![0]!, config.meta.board);
		config.items.warehouse!.merge = [
			{
				action: "space",
				space: {
					type: "space",
					spaceUid: "home",
				},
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
		positioned.spaceUid = spaceUid;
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
			space: {
				type: "space",
				spaceUid: "room-9",
			},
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
		expect(runtime.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "room-9",
			}),
		);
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

it("uses ordinary placement when an earlier Space outcome shrinks the target past the authored origin", () => {
	const { config, state } = fixtureFn();
	const room = config.spaces![0]!;
	room.width = 9;
	room.height = 5;
	config.start.initialSpaceUids = [
		"home",
		"room",
	];
	config.spaces!.push({
		atmosphereUid: "atmosphere:default",
		uid: "small",
		mask: [],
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
		type: "space-reset",
		spaceUid: "small",
		targetSpaceUid: "room",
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
	expect(
		runtime.spaceUidByInstance[
			readSpaceInstanceIdFn({
				spaceUid: "room",
			})
		],
	).toBe("small");
	expect(runtime.items.filter(({ item }) => item.uid === "token")).toMatchObject([
		{
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "room",
				}),
				position: {
					x: 2,
					y: 0,
				},
			},
		},
	]);
});
