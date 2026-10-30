import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";

import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { evaluateConditionsFx } from "~/production-condition/fx/evaluateConditionsFx";
import type { WhenSchema } from "~/production-condition/schema/WhenSchema";
import { resolveOutcomeRulesEnabledFx } from "~/outcome/fx/resolveOutcomeRulesEnabledFx";
import { lineRunRuntime } from "~test/production-line/support/lineRunTestRuntime";

const origin = {
	scope: "board",
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x: 0,
		y: 0,
	},
} as const;
const permit = {
	type: "exists",
	query: {
		distance: "far",
		selector: {
			type: "item",
			itemUid: "permit",
		},
	},
} satisfies WhenSchema.Type;
const blocker = {
	...permit,
	query: {
		...permit.query,
		selector: {
			type: "item",
			itemUid: "blocker",
		},
	},
} satisfies WhenSchema.Type;

it("short-circuits the first rejected condition without querying later conditions", () => {
	const runtime = lineRunRuntime({
		permit: true,
	});
	const readFn = vi.fn(() => runtime);
	const active = Effect.runSync(
		evaluateConditionsFx({
			origin,
			conditions: [
				permit,
				blocker,
				permit,
			],
		}).pipe(
			Effect.provideService(RuntimeFx, {
				read: Effect.sync(readFn),
			}),
		),
	);
	expect(active).toBe(false);
	expect(readFn).toHaveBeenCalledTimes(2);
});

it("evaluates matching conjunctions at the captured origin, not the viewed space", () => {
	const runtime = {
		...lineRunRuntime({
			permit: true,
		}),
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: "room-9",
		}),
	};
	const readFn = vi.fn(() => runtime);
	const active = Effect.runSync(
		evaluateConditionsFx({
			origin,
			conditions: [
				permit,
				{
					...permit,
					type: "count",
					count: 1,
				},
			],
		}).pipe(
			Effect.provideService(RuntimeFx, {
				read: Effect.sync(readFn),
			}),
		),
	);
	expect(active).toBe(true);
	expect(readFn).toHaveBeenCalledTimes(2);
});

it("stops outcome rule evaluation after a failed enable gate before a later disable rule", () => {
	const runtime = lineRunRuntime({
		permit: true,
	});
	const readFn = vi.fn(() => runtime);
	const enabled = Effect.runSync(
		resolveOutcomeRulesEnabledFx({
			origin,
			rules: [
				{
					type: "enable",
					when: [
						permit,
						blocker,
					],
				},
				{
					type: "disable",
					when: [
						permit,
					],
				},
			],
		}).pipe(
			Effect.provideService(RuntimeFx, {
				read: Effect.sync(readFn),
			}),
		),
	);
	expect(enabled).toBe(false);
	expect(readFn).toHaveBeenCalledTimes(2);
});
