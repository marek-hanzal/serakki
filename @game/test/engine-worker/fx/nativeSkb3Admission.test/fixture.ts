import { createJobTestConfig, JobTestUids } from "~test/production-job/support/jobTestConfig";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";

const magic = [
	0x53,
	0x4b,
	0x42,
	0x33,
] as const;
const commandFn = (...body: readonly number[]) =>
	Uint8Array.from([
		...magic,
		Skb3.MessageKind.Command,
		...body,
	]);
const withByteFn = (bytes: Uint8Array, at: number, value: number) => {
	const changed = bytes.slice();
	changed[at] = value;
	return changed;
};

/** Named byte inputs the native SKB3 command reader must refuse before dispatch. */
export const createMalformedCommandInputsFn = (
	encodeFn: (value: unknown) => Uint8Array,
): readonly (readonly [
	string,
	Uint8Array,
])[] => {
	const start = encodeFn({
		op: Skb3.Command["game.start"],
		payload: {},
	});
	const advance = encodeFn({
		op: Skb3.Command["simulation.advance"],
		payload: {
			steps: 1,
		},
	});
	return [
		...[
			start,
			advance,
		].flatMap((source) =>
			Array.from(
				{
					length: source.length,
				},
				(_, size) =>
					[
						`${source.length}-byte command cut to ${size}`,
						source.slice(0, size),
					] as const,
			),
		),
		[
			"trailing byte",
			Uint8Array.from([
				...start,
				0,
			]),
		],
		[
			"JSON text",
			new TextEncoder().encode('{"op":"game.start"}'),
		],
		[
			"SKB2 magic",
			withByteFn(start, 3, 0x32),
		],
		[
			"query kind as command",
			withByteFn(start, 4, Skb3.MessageKind.Query),
		],
		[
			"value kind as command",
			withByteFn(start, 4, Skb3.MessageKind.Value),
		],
		[
			"unknown kind",
			withByteFn(start, 4, 8),
		],
		[
			"non-minimal varint op",
			commandFn(0x82, 0x00),
		],
		[
			"trailing byte after unassigned op 2",
			commandFn(2, 0x00),
		],
		[
			"non-minimal varint steps",
			commandFn(Skb3.Command["simulation.advance"], 0x81, 0x00),
		],
		[
			"non-minimal clock varint",
			commandFn(Skb3.Command["cheat.setWorldTime"], 0x80, 0x00),
		],
	];
};

/** Only Forge is populated by game.start. Both authored Interval definitions must be admitted first. */
export const createIntervalConstructInputsFn = () => {
	const { forge, tool, home, toolCondition } = JobTestUids;
	const base = readCoreGameConfigFn(prepareGameConfigFn(createJobTestConfig()));
	const ruleGroup = base.items[forge].conditions[0].root;
	if (ruleGroup.type !== "group") throw new Error("Expected a Rule group in the forge fixture.");
	const interval = {
		uid: 4100,
		intervalMs: 100,
		type: "sequence",
		outcome: [],
	};
	const toolInterval = {
		...interval,
		uid: 4101,
	};
	const constructFn = (definition: unknown, interactions?: unknown) => ({
		config: {
			...base,
			items: {
				...base.items,
				[forge]: {
					...base.items[forge],
					interval: [
						interval,
					],
				},
				[tool]: {
					...base.items[tool],
					interval: [
						definition,
					],
					interactions,
				},
			},
			spaces: base.spaces.map((space) =>
				space.uid === home
					? {
							...space,
							board: [
								{
									x: 0,
									y: 0,
									itemUid: forge,
								},
							],
						}
					: space,
			),
		},
		preferences: {
			simpleMode: false,
			cheats: false,
		},
		initial: {
			kind: "new",
			random: [
				1,
				2,
				3,
				4,
			],
		},
	});

	return {
		valid: constructFn(toolInterval),
		invalid: [
			[
				"duplicate across Items",
				constructFn(interval),
			],
			[
				"duplicate with a Rule group",
				constructFn({
					...toolInterval,
					uid: ruleGroup.uid,
				}),
			],
			[
				"duplicate with an Interaction",
				constructFn(toolInterval, [
					{
						uid: toolInterval.uid,
						on: "apply",
						selector: {
							type: "any",
						},
					},
				]),
			],
			[
				"period shorter than a tick",
				constructFn({
					...toolInterval,
					intervalMs: 99,
				}),
			],
			[
				"Condition belongs to another Item",
				constructFn({
					...toolInterval,
					available: toolCondition,
				}),
			],
			[
				"unknown Outcome",
				constructFn({
					...toolInterval,
					outcome: [
						{
							type: "unknown",
						},
					],
				}),
			],
			[
				"Item Outcome with both a destination and an exact target",
				constructFn({
					...toolInterval,
					outcome: [
						{
							type: "item",
							subject: "item",
							itemUid: tool,
							quantity: {
								min: 1,
								max: 1,
							},
							destination: {
								type: "space",
								spaceUid: home,
							},
							target: {
								type: "position",
								spaceUid: home,
								x: 1,
								y: 0,
							},
						},
					],
				}),
			],
		] as const,
	};
};
