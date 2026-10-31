import { constantConditions } from "~test/condition/support/constantConditions";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { Effect } from "effect";
import { expect, it } from "vitest";

import {
	inputRuntimeTestConfig,
	sourceLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { checkRuntimeDeliveriesFn } from "~/production-delivery/fn/checkRuntimeDeliveriesFn";
import { reconcileOutboundDeliveriesRuntimeFx } from "~/production-delivery/fx/reconcileOutboundDeliveriesRuntimeFx";

const workshop = inputRuntimeTestConfig.items.workshop;
const config = GameConfigSchema.parse({
	...inputRuntimeTestConfig,
	items: {
		...inputRuntimeTestConfig.items,
		workshop: {
			...constantConditions,
			...workshop,
			production: {
				...workshop.production,
				lines: [
					"b:c",
					"c",
				].map((uid) => ({
					...workshop.production!.lines[0],
					uid,
					lineUid: uid,
				})),
			},
			lines: [
				"b:c",
				"c",
			].map((id) => ({
				...workshop.lines[0],
				uid: id,
				input: workshop.lines[0].input.map((input) =>
					input.type === "materials"
						? {
								...input,
								quantity: {
									min: 1,
									max: 1,
								},
							}
						: input,
				),
			})),
		},
	},
});

const createDeliveriesFx = Effect.gen(function* () {
	for (const [id, itemUid, x] of [
		[
			"runtime:a",
			"workshop",
			0,
		],
		[
			"runtime:a:b",
			"workshop",
			1,
		],
		[
			"water:first",
			"water",
			2,
		],
		[
			"water:second",
			"water",
			3,
		],
	] as const) {
		yield* spawnItemFx({
			id,
			itemUid,
			location: sourceLocation(x),
		});
	}
	const runtime = yield* readRuntimeFx();
	return {
		...runtime,
		items: runtime.items.map((item) => {
			if (item.item.uid !== "water") return item;
			const first = item.id === "water:first";
			return {
				...item,
				location: {
					scope: "delivery" as const,
					phase: "outbound" as const,
					generation: 0,
					origin: sourceLocation(first ? 2 : 3),
					remainingDurationMs: 100,
					target: {
						kind: "line-input" as const,
						ownerItemId: first ? "runtime:a" : "runtime:a:b",
						executionUid: readItemLineUseUidFn({
							type: "production",
							uid: first ? "b:c" : "c",
						}),
						inputIndex: 0,
					},
				},
			};
		}),
	} satisfies RuntimeSchema.Type;
});

it("keeps distinct owner and line identities independent during delivery reconciliation", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			const runtime = yield* createDeliveriesFx;
			expect(
				checkRuntimeDeliveriesFn({
					runtime,
				}),
			).toEqual([]);
			const reconciled = yield* reconcileOutboundDeliveriesRuntimeFx({
				runtime,
			});
			return {
				runtime,
				reconciled,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.reconciled).toBe(result.runtime);
});
