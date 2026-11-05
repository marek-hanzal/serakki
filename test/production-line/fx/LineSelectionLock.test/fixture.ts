import { Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { attemptItemTimerLineFx } from "~/item-schedule/fx/attemptItemTimerLineFx";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";
import type { LineSelectionPool } from "~/production-line/type/LineSelectionPool";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";

import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";

export const locationFn = (x = 0) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y: 0,
	},
});
export const lockFn = (unlock = "permit"): OutcomeSchema.Type => ({
	type: "lock",
	unlock,
});
export const count: OutcomeSchema.Type = {
	type: "counter",
	target: {
		type: "self",
	},
	counterUid: "count",
	operation: "add",
	amount: 1,
};
export const spawnFn = (itemUid: string, quantity = 1): OutcomeSchema.Type => ({
	type: "item",
	subject: "item",
	itemUid,
	quantity: {
		min: quantity,
		max: quantity,
	},
	placement: "random",
});
export const tableFn = (outcome: readonly OutcomeSchema.Type[]) => ({
	type: "sequence",
	outcome,
});
export const lineFn = (
	uid: string,
	outcomes: readonly OutcomeSchema.Type[] = [
		lockFn(),
		count,
	],
) =>
	LineSchema.parse({
		uid,
		title: uid,
		input: [],
		outcome: tableFn(outcomes),
	});

export const configFn = ({
	a = [
		lockFn(),
		count,
	],
	b = [
		lockFn(),
		count,
	],
}: {
	a?: readonly OutcomeSchema.Type[];
	b?: readonly OutcomeSchema.Type[];
} = {}) => {
	const config = createInteractionTestConfig({
		board: {
			width: 8,
			height: 2,
		},
		rule: {
			uid: "interaction",
			on: "apply",
			selector: {
				type: "item",
				itemUid: "target",
			},
			dragged: [
				{
					line: lineFn("interaction:a", a),
					available: "unblocked",
					weight: 1,
				},
			],
			receiver: [
				{
					line: lineFn("interaction:b", b),
					available: "blocked",
					weight: 1,
				},
			],
		},
	});
	const conditions = [
		...config.items.source.conditions,
		...[
			{
				uid: "permit",
				itemUid: "output",
			},
			{
				uid: "blocked",
				itemUid: "blocker",
				not: false,
			},
			{
				uid: "unblocked",
				itemUid: "blocker",
				not: true,
			},
			{
				uid: "not-permitted",
				itemUid: "output",
				not: true,
			},
		].map(({ uid, itemUid, not = false }) => ({
			uid,
			title: uid,
			root: {
				type: "group" as const,
				operator: "and" as const,
				uid: `group:${uid}`,
				title: uid,
				not: false,
				children: [
					{
						type: "range" as const,
						min: 1,
						not,
						query: {
							selector: {
								type: "item" as const,
								itemUid,
							},
							distance: "far" as const,
						},
					},
				],
			},
		})),
	];
	config.items.source = {
		...config.items.source,
		conditions,
		counters: [
			{
				uid: "count",
				title: "Count",
				initial: 0,
				min: 0,
				max: 100,
			},
		],

		interval: {
			intervalMs: 100,
			lines: [
				{
					line: lineFn("a", a),
					available: "unblocked",
					weight: 1,
				},
				{
					line: lineFn("b", b),
					available: "blocked",
					weight: 1,
				},
			],
		},
		lifetime: {
			durationMs: 100,
			lines: [
				{
					line: lineFn("lifetime:a", a),
					available: "unblocked",
					weight: 1,
				},
				{
					line: lineFn("lifetime:b", b),
					available: "blocked",
					weight: 1,
				},
			],
		},
		reactions: [
			"r1",
			"r2",
		].map((uid) => ({
			uid,
			title: uid,
			conditionUid: "condition:nighttime",
			lines: [
				{
					line: {
						...lineFn(uid === "r1" ? "reaction:a" : "reaction:r2:a", a),
					},
					available: "unblocked",
					weight: 1,
				},
				{
					line: {
						...lineFn(uid === "r1" ? "reaction:b" : "reaction:r2:b", b),
					},
					available: "blocked",
					weight: 1,
				},
			],
		})),
	};
	config.items.target = {
		...config.items.target,
		counters: [
			{
				uid: "count",
				title: "Count",
				initial: 0,
				min: 0,
				max: 100,
			},
		],
	};
	return GameConfigSchema.parse(config);
};
export const spawnOwnerFx = (id = "owner", x = 0) =>
	spawnItemFx({
		id,
		itemUid: "source",
		location: locationFn(x),
	});
export const spawnMarkerFx = (itemUid: string, x = 6) =>
	spawnItemFx({
		id: `marker:${itemUid}`,
		itemUid,
		location: locationFn(x),
	});
export const poolFn = (
	source: LineSelectionPool.Source = {
		type: "interval",
	},
	itemId = "owner",
): LineSelectionPool => ({
	owner: {
		type: "item",
		itemId,
		itemUid: "source",
	},
	source,
});
export const attemptFx = Effect.fnUntraced(function* (
	runtime: RuntimeSchema.Type,
	type: "interval" | "lifetime" = "interval",
) {
	const item = runtime.items.find(({ id }) => id === "owner")!;
	return yield* attemptItemTimerLineFx({
		item,
		type,
		origin: locationFn(),
		runtime,
		randomSeed: "lock-attempt",
	});
});
export const commitAttemptFx = () =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const result = yield* attemptFx(runtime);
			return [
				result,
				result.runtime,
				result.facts,
			] as const;
		}),
	);
