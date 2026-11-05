import { readOutcomeConditionsFn } from "~/outcome/fn/readOutcomeConditionsFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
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
		config.items.warehouse!.interactions = [
			{
				uid: "interaction:7633afc1a10d59d458ec1123",
				on: "receive" as const,
				selector: {
					type: "any",
				},
				dragged: [
					{
						lineUid: "interaction-line:7633afc1a10d59d458ec1123:dragged",
						weight: 1,
					},
				],
			},
		];
		config.items.warehouse!.lines.push({
			uid: "interaction-line:7633afc1a10d59d458ec1123:dragged",
			title: "dragged Apply/Receive",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome: {
				type: "roll-set",
				sets: [
					{
						type: "roll",
						weight: 1,
						enable: "condition:always",
						disable: "condition:never",
						roll: [
							{
								chance: 1,
								outcome: [
									{
										type: "item",
										subject: "self",
										placement: "drop",
										destination: {
											type: "space",
											spaceUid: "home",
										},
										enable: "condition:always",
										disable: "condition:never",
									},
								],
							},
						],
					},
				],
			},
		});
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
		const output = readOutcomeRollsFn(
			readOutcomeSetsFn(config.items.warehouse!.lines[0]!.outcome!)[0]!,
		)[0]!.outcome;
		output.shift();
		const positioned = output[0]!;
		if (positioned.type !== "item" || positioned.subject !== "item")
			throw new Error("Expected Item outcome");
		positioned.destination = {
			type: "space",
			spaceUid,
		};
		positioned.position = {
			x: 8,
			y: 4,
		};
		const gates = readOutcomeConditionsFn(positioned);
		if (gates === undefined) throw new Error("Expected conditional fixture outcome.");
		Object.assign(positioned, {
			...gates,
			enable: "condition:warehouse-at-origin",
		});

		output.unshift({
			type: "space",
			space: {
				type: "space",
				spaceUid: "room-9",
			},
			...constantOutcomeConditions,
		});
		const runtime = Effect.runSync(
			Effect.gen(function* () {
				yield* enqueueDefaultLineFx({
					ownerItemId: "first",
				});
				yield* advanceRuntimeElapsedFx({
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
		conditions: [],
		lines: [],
		atmosphereUid: "atmosphere:default",
		uid: "small",
		mask: [],
		title: "Small",
		width: 3,
		height: 1,
		board: [],
	});
	state.items = state.items.filter(({ id }) => id === "first");
	const output = readOutcomeRollsFn(
		readOutcomeSetsFn(config.items.warehouse!.lines[0]!.outcome!)[0]!,
	)[0]!.outcome;
	output.shift();
	const positioned = output[0]!;
	if (positioned.type !== "item" || positioned.subject !== "item")
		throw new Error("Expected Item outcome");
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
		...constantOutcomeConditions,
	});
	const runtime = Effect.runSync(
		Effect.gen(function* () {
			yield* enqueueDefaultLineFx({
				ownerItemId: "first",
			});
			yield* advanceRuntimeElapsedFx({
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
