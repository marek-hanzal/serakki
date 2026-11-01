import { constantConditions } from "~test/condition/support/constantConditions";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import {
	boardFn,
	configFn,
	originalStateFn,
	activeFx,
} from "~test/item-merge/fx/ItemStack.lifecycle.test/fixture";
import { tableFn } from "./OutcomeSettlement.test/fixture";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeWithTransitionFx } from "~/game-runtime/fx/modifyRuntimeWithTransitionFx";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { LineSchema } from "~/production-line/schema/LineSchema";

it("queued Stack and Restore keep later Move bound to their original owner while ordinary later outputs still settle", () => {
	const config = configFn();
	const itemOutput = {
		subject: "item" as const,
		type: "item" as const,
		itemUid: "output:a",
		quantity: {
			min: 1,
			max: 1,
		},
		placement: "drop" as const,
		...constantOutcomeConditions,
	};
	config.items.target.lines = [
		LineSchema.parse({
			...constantLineConditions,
			uid: "stack-owner",
			title: "Stack",
			input: [],
			outcome: tableFn([
				{
					type: "stack",
					itemUid: "result",
					...constantOutcomeConditions,
				},
				{
					type: "move",
					distance: "far",
					...constantOutcomeConditions,
				},
				itemOutput,
			]),
		}),
	];
	config.items.target.production = {
		maxQueueSize: config.items.target.production?.maxQueueSize ?? 1,
		lines: [
			{
				uid: "stack-owner",
				lineUid: "stack-owner",
				runtimeMs: 0,
				default: false,
				ui: "default",
				show: "condition:always",
				hide: "condition:never",
			},
		],
	};
	config.items.result.lines = [
		LineSchema.parse({
			...constantLineConditions,
			uid: "restore-owner",
			title: "Restore",
			input: [],
			outcome: tableFn([
				{
					type: "restore",
					...constantOutcomeConditions,
				},
				{
					type: "move",
					distance: "far",
					...constantOutcomeConditions,
				},
				{
					...itemOutput,
					itemUid: "output:b",
				},
			]),
		}),
	];
	config.items.result.production = {
		maxQueueSize: config.items.result.production?.maxQueueSize ?? 1,
		lines: [
			{
				uid: "restore-owner",
				lineUid: "restore-owner",
				runtimeMs: 0,
				default: false,
				ui: "default",
				show: "condition:always",
				hide: "condition:never",
			},
		],
	};
	const state = originalStateFn();
	state.items = state.items.filter(({ id }) => id !== "food");
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* enqueueLineFx({
				ownerItemId: "original",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "stack-owner",
				}),
			});
			const queued = yield* readRuntimeFx();
			yield* runTickRuntimeByFx({
				elapsedMs: 100,
			});
			const pushed = yield* (yield* CommittedTransitionsFx).read;
			const top = yield* activeFx("result");
			yield* enqueueLineFx({
				ownerItemId: top.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "restore-owner",
				}),
			});
			yield* runTickRuntimeByFx({
				elapsedMs: 100,
			});
			return {
				queued,
				top,
				pushed,
				popped: yield* (yield* CommittedTransitionsFx).read,
			};
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
	expect(result.queued.jobQueue).toHaveLength(1);
	expect(result.queued.items.some(({ location }) => location.scope === "stack")).toBe(false);
	expect(result.top.location).toEqual(boardFn(1));
	expect(result.pushed.runtime.items.find(({ id }) => id === "original")?.location).toEqual({
		scope: "stack",
		ownerItemId: result.top.id,
	});
	expect(result.popped.runtime.items.find(({ id }) => id === "original")?.location).toEqual(
		boardFn(1),
	);
	expect(result.popped.runtime.items.some(({ id }) => id === result.top.id)).toBe(false);
	expect(
		result.popped.runtime.items.filter(
			({ item }) => item.uid === "output:a" || item.uid === "output:b",
		),
	).toHaveLength(2);
	expect(result.pushed.events.some((event) => event.type === "item:moved")).toBe(false);
	expect(result.popped.events.some((event) => event.type === "item:moved")).toBe(false);
	expect(result.popped.runtime.jobs).toEqual([]);
	expect(result.popped.runtime.jobQueue).toEqual([]);
});

it("empty Restore from an ordinary queued outcome removes its exact owner and frees the Board cell", () => {
	const config = configFn();
	config.items.target.lines = [
		LineSchema.parse({
			...constantLineConditions,
			uid: "empty-restore",
			title: "Restore",
			input: [],
			outcome: tableFn([
				{
					type: "restore",
					...constantOutcomeConditions,
				},
			]),
		}),
	];
	config.items.target.production = {
		maxQueueSize: config.items.target.production?.maxQueueSize ?? 1,
		lines: [
			{
				uid: "empty-restore",
				lineUid: "empty-restore",
				runtimeMs: 0,
				default: false,
				ui: "default",
				show: "condition:always",
				hide: "condition:never",
			},
		],
	};
	const state = originalStateFn();
	state.items = state.items.filter(({ id }) => id !== "food");
	const runtime = Effect.runSync(
		Effect.gen(function* () {
			yield* enqueueLineFx({
				ownerItemId: "original",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "empty-restore",
				}),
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
	expect(runtime.items).toEqual([]);
	expect(runtime.jobs).toEqual([]);
	expect(runtime.jobQueue).toEqual([]);
	expect(runtime.defaultProductionByOwnerItemId).toEqual({});
});

it.each([
	"stack",
	"restore",
] as const)("rolls %s and its later failed output back as one unchanged transition", (type) => {
	const config = configFn();
	const state = originalStateFn();
	state.items = state.items.filter(({ id }) => id !== "food");
	if (type === "restore") {
		state.items[0].location = {
			scope: "stack",
			ownerItemId: "top",
		};
		state.items.push({
			id: "top",
			itemUid: "output",
			location: boardFn(1),
		});
	}
	const ownerId = type === "stack" ? "original" : "top";
	const action: OutcomeSchema.Type =
		type === "stack"
			? {
					type,
					itemUid: "result",
					...constantOutcomeConditions,
				}
			: {
					type,
					...constantOutcomeConditions,
				};
	const outcome = tableFn([
		action,
		{
			subject: "item" as const,
			type: "item",
			itemUid: "output:a",
			placement: "drop",
			quantity: {
				min: 8,
				max: 8,
			},
			...constantOutcomeConditions,
		},
	]);
	const result = Effect.runSync(
		Effect.gen(function* () {
			const before = yield* (yield* CommittedTransitionsFx).read;
			const attempted = yield* modifyRuntimeWithTransitionFx((runtime) =>
				Effect.gen(function* () {
					const owner = runtime.items.find(({ id }) => id === ownerId);
					if (owner === undefined) throw new Error("Missing outcome owner.");
					const { origin } = yield* readItemPhysicalContextFx({
						item: owner,
						runtime,
					});
					const resolved = yield* resolveOutcomeTableFx({
						definitions: {
							uid: "owner",
							...constantConditions,
						},
						ownerItemId: ownerId,
						origin,
						outcome,
					});
					const effects = yield* applyOutcomeTableFx({
						outcome: resolved,
						runtime,
					});
					if (effects.type === "block") return yield* effects.error;
					const next = effects.runtime;
					return [
						effects,
						next,
					] as const;
				}),
			).pipe(Effect.result);
			return {
				attempted,
				before,
				after: yield* (yield* CommittedTransitionsFx).read,
			};
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
	expect(Result.isFailure(result.attempted)).toBe(true);
	if (Result.isFailure(result.attempted))
		expect(result.attempted.failure._tag).toBe("PlacementUnavailableError");
	expect(result.after).toBe(result.before);
});
