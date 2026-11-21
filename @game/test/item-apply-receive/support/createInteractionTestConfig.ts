import type { z } from "zod";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";

export const InteractionTestUids = {
	source: 11,
	target: 12,
	result: 13,
	output: 14,
	outputA: 15,
	outputB: 16,
	blocker: 17,
	home: 101,
	room9: 102,
	room7: 103,
	cleared: 104,
	remote: 105,
	room2: 106,
	atmosphere: 201,
} as const;
const U = InteractionTestUids;

export namespace createInteractionTestConfig {
	export type Interaction = z.input<typeof InteractionSchema>;
	export interface Props {
		readonly board?: {
			readonly width: number;
			readonly height: number;
		};
		/** The Source's authored interactions; none by default. */
		readonly rule?: Interaction | readonly Interaction[];
		/** Fields replacing those of the same-UID role Item, or extra Items. */
		readonly items?: readonly createTestConfigFn.Item[];
		readonly counters?: createTestConfigFn.Props["counters"];
		readonly groups?: createTestConfigFn.Props["groups"];
	}
}
/** Seven plain role Items in six equal Spaces; a test authors only the gameplay it exercises. */
export const createInteractionTestConfig = ({
	board = {
		width: 4,
		height: 2,
	},
	rule = [],
	items = [],
	counters,
	groups,
}: createInteractionTestConfig.Props = {}) => {
	const [first, ...rest] =
		"on" in rule
			? [
					rule,
				]
			: rule;
	const roles: createTestConfigFn.Item[] = [
		{
			uid: U.source,
			...(first === undefined
				? {}
				: {
						interactions: [
							first,
							...rest,
						],
					}),
		},
		...[
			U.target,
			U.result,
			U.output,
			U.outputA,
			U.outputB,
			U.blocker,
		].map((uid) => ({
			uid,
		})),
	];
	return createTestConfigFn({
		counters,
		groups,
		atmospheres: [
			{
				uid: U.atmosphere,
				title: "Default",
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
			},
		],
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: U.home,
			initialSpaceUids: [
				U.home,
			],
		},
		items: [
			...roles.map((role) => ({
				...role,
				...items.find(({ uid }) => uid === role.uid),
			})),
			...items.filter(({ uid }) => !roles.some((role) => role.uid === uid)),
		],
		spaces: [
			U.home,
			U.room9,
			U.room7,
			U.cleared,
			U.remote,
			U.room2,
		].map((uid) => ({
			uid,
			...board,
		})),
	});
};

/** One deterministic Sequence of the given Outcomes; the destination field checks their kinds. */
export const sequenceFn = <const First extends object, const Rest extends readonly object[]>(
	first: First,
	...rest: Rest
): {
	type: "sequence";
	outcome: [
		First,
		...Rest,
	];
} => ({
	type: "sequence",
	outcome: [
		first,
		...rest,
	],
});
/** The dragged Source drops itself, optionally into another Space. */
export const selfDropFn = (
	destination?:
		| "previous"
		| {
				readonly type: "space";
				readonly spaceUid: number;
		  },
) =>
	sequenceFn({
		type: "item",
		subject: "self",
		placement: "drop",
		...(destination === undefined
			? {}
			: {
					destination,
				}),
	});
export const itemOutputFn = ({
	itemUid = U.output,
	placement = "drop",
	quantity = 1,
}: {
	itemUid?: number;
	placement?: "drop" | "random";
	quantity?: number;
} = {}) => ({
	subject: "item" as const,
	type: "item" as const,
	itemUid,
	placement,
	quantity: {
		min: quantity,
		max: quantity,
	},
});
