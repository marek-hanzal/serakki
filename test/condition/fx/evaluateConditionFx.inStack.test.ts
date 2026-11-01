import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { inputRuntimeTestConfig } from "~test/production-input/support/inputRuntimeTestConfig";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { queryFx } from "~/item-query/fx/queryFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { resolveJobRunnableFx } from "~/production-job/fx/resolveJobRunnableFx";
import { createJobRunnableSnapshotFx } from "~/production-job/fx/createJobRunnableSnapshotFx";
import { resolveLineRunFx } from "~/production-job/fx/resolveLineRunFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import {
	boardFn,
	inputFn,
	itemFn,
	jobFn,
	query,
	runtimeFn,
	water,
} from "~test/item-query/fx/queryFx.snapshot.test/fixture";

const definition = ItemSchema.parse({
	...constantConditions,
	...water,
	lines: [
		{
			...constantLineConditions,
			uid: "enabled-in-stack",
			title: "Dream work",
			input: [],
			enable: "condition:in-stack",
		},
		{
			...constantLineConditions,
			uid: "disabled-in-stack",
			title: "Awake work",
			input: [],
			disable: "condition:in-stack",
		},
	],
	production: {
		maxQueueSize: 1,
		lines: [
			{
				uid: "enabled-in-stack",
				lineUid: "enabled-in-stack",
				runtimeMs: 1000,
				default: false,
				ui: "default",
				show: "condition:always",
				hide: "condition:never",
			},
			{
				uid: "disabled-in-stack",
				lineUid: "disabled-in-stack",
				runtimeMs: 1000,
				default: false,
				ui: "default",
				show: "condition:always",
				hide: "condition:never",
			},
		],
	},
	lifetime: {
		durationMs: 600,
		lines: [],
	},
	ruleSets: [
		...inputRuntimeTestConfig.items.water.ruleSets,
		{
			uid: "ruleset:in-stack",
			title: "In stack",
			rules: [
				{
					type: "in-stack",
					not: false,
				},
			],
		},
	],
	conditions: [
		...inputRuntimeTestConfig.items.water.conditions,
		{
			uid: "condition:in-stack",
			title: "In stack",
			ruleSets: [
				{
					ruleSetUid: "ruleset:in-stack",
					not: false,
				},
			],
		},
	],
});

const config = prepareGameConfigFn({
	...inputRuntimeTestConfig,
	items: {
		...inputRuntimeTestConfig.items,
		water: {
			...constantConditions,
			...definition,
		},
	},
	spaces: [
		...inputRuntimeTestConfig.spaces,
		{
			ruleSets: [],
			conditions: [],
			lines: [],
			uid: "room",
			title: "Room",
			width: 5,
			height: 2,
			atmosphereUid: "atmosphere:default",
			mask: [],
			board: [],
		},
	],
});

const authoredDefinition = config.itemById.get("water");
if (authoredDefinition === undefined) throw new Error("Expected authored fixture owner.");

it("separates hidden sleeping material from live nested rooms and evaluates rules for the exact subject", () => {
	const room = readSpaceInstanceIdFn({
		spaceUid: "room",
		ownerItemId: "sleeping",
	});
	const nestedRoom = readSpaceInstanceIdFn({
		spaceUid: "room",
		ownerItemId: "inside",
	});
	const items = [
		itemFn("top", boardFn(), definition),
		{
			...itemFn(
				"sleeping",
				{
					scope: "stack",
					ownerItemId: "top",
				},
				definition,
			),
			inventories: {
				room,
			},
		},
		itemFn("held", inputFn("sleeping"), definition),
		{
			...itemFn(
				"inside",
				{
					...boardFn(),
					space: room,
				},
				definition,
			),
			inventories: {
				room: nestedRoom,
			},
		},
		itemFn(
			"deep",
			{
				...boardFn(),
				space: nestedRoom,
			},
			definition,
		),
		itemFn("beside", boardFn(1), definition),
	].map((item) => ({
		...item,
		schedule: {
			remainingDurationMs: 600,
		},
	}));
	const jobs = [
		"top",
		"deep",
		"sleeping",
	].map((ownerItemId) => ({
		...jobFn(`job:${ownerItemId}`, ownerItemId),
		lineUid: "enabled-in-stack",
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "enabled-in-stack",
		}),
	}));
	const base = runtimeFn(items, jobs);
	const runtime = {
		...base,
		spaceUidByInstance: {
			...base.spaceUidByInstance,
			[room]: "room",
			[nestedRoom]: "room",
		},
	};
	const result = Effect.runSync(
		Effect.gen(function* () {
			const facts = new Map<string, boolean>();
			for (const item of items)
				facts.set(
					item.id,
					yield* evaluateConditionFx({
						definitions: authoredDefinition,
						conditionUid: "condition:in-stack",
						origin: boardFn(),
						subjectItemId: item.id,
					}).pipe(Effect.map(({ active }) => active)),
				);
			const present = yield* queryFx({
				origin: boardFn(),
				candidates: "physical",
				query: {
					...query,
					distance: "spaces",
				},
			});
			const local = yield* queryFx({
				origin: boardFn(),
				candidates: "physical",
				query,
			});
			const enabled = yield* resolveLineRunFx({
				ownerItemId: "deep",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "enabled-in-stack",
				}),
				runtime,
			});
			const disabled = yield* resolveLineRunFx({
				ownerItemId: "deep",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "disabled-in-stack",
				}),
				runtime,
			});
			const awake = yield* resolveLineRunFx({
				ownerItemId: "top",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "disabled-in-stack",
				}),
				runtime,
			});
			const snapshot = yield* createJobRunnableSnapshotFx(runtime);
			const runnable = [];
			for (const job of jobs)
				runnable.push([
					yield* resolveJobRunnableFx({
						job,
						runtime,
					}),
					yield* resolveJobRunnableFx({
						job,
						runtime,
						snapshot,
					}),
				]);
			return {
				facts,
				present: present.map((item) => item.id),
				local: local.map((item) => item.id),
				enabled: enabled.enable,
				disabled: disabled.enable,
				awake: awake.enable,
				runnable,
			};
		}).pipe(
			Effect.provideService(GameConfigFx, config),
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(runtime),
			}),
		),
	);

	expect(Object.fromEntries(result.facts)).toEqual({
		top: false,
		sleeping: true,
		held: true,
		inside: true,
		deep: true,
		beside: false,
	});
	expect(result.present).toEqual([
		"top",
		"inside",
		"deep",
		"beside",
	]);
	expect(result.local).toEqual([
		"top",
		"beside",
	]);
	expect(result.enabled).toBe(true);
	expect(result.disabled).toBe(false);
	expect(result.awake).toBe(true);
	expect(result.runnable).toEqual([
		[
			false,
			false,
		],
		[
			true,
			true,
		],
		[
			false,
			false,
		],
	]);
});

it("uses the captured exact owner for outcome set and candidate rules sharing the same physical origin", () => {
	const runtime = runtimeFn([
		itemFn("top", boardFn()),
		itemFn("sleeping", {
			scope: "stack",
			ownerItemId: "top",
		}),
		itemFn("held", inputFn("sleeping")),
	]);
	const candidates = [
		{
			subject: "item" as const,
			type: "item",
			itemUid: "water",
			quantity: {
				min: 1,
				max: 1,
			},
		},
		{
			type: "space",
			space: {
				type: "inventory",
				spaceUid: "room",
			},
		},
		{
			type: "stack",
			itemUid: "water",
		},
		{
			type: "restore",
		},
		{
			type: "move",
			distance: "near",
		},
		{
			type: "playlist",
		},
		{
			type: "space-reset",
			spaceUid: "room",
		},
	];
	const enabled = OutcomeTableSchema.parse([
		{
			...constantOutcomeConditions,
			enable: "condition:in-stack",
			roll: [
				{
					type: "guaranteed",
					outcome: candidates.map((candidate) => ({
						...candidate,
						...constantOutcomeConditions,
						enable: "condition:in-stack",
					})),
				},
			],
		},
	]);
	const disabled = OutcomeTableSchema.parse([
		{
			...constantOutcomeConditions,
			roll: [
				{
					type: "guaranteed",
					outcome: candidates.map((candidate) => ({
						...candidate,
						...constantOutcomeConditions,
						disable: "condition:in-stack",
					})),
				},
			],
		},
	]);
	const result = Effect.runSync(
		Effect.gen(function* () {
			const resolved = [];
			for (const ownerItemId of [
				"held",
				"top",
			]) {
				for (const outcome of [
					enabled,
					disabled,
				]) {
					const result = yield* resolveOutcomeTableFx({
						definitions: authoredDefinition,
						ownerItemId,
						origin: boardFn(),
						outcome,
					});
					resolved.push(
						result.roll.flatMap((roll) => roll.outcome.map((entry) => entry.type)),
					);
				}
			}
			return resolved;
		}).pipe(
			Effect.provideService(GameConfigFx, config),
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(runtime),
			}),
		),
	);

	const all = [
		"item",
		"inventory",
		"stack",
		"restore",
		"move",
		"playlist",
		"space-reset",
	];
	expect(result).toEqual([
		all,
		[],
		[],
		all,
	]);
});
