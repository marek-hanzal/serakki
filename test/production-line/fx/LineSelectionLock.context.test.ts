import { requireReactionLinesFn } from "~test/reaction/support/requireReactionLinesFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { selectItemLineFx } from "~/item-definition/fx/selectItemLineFx";
import { applyLockOutcomeFx } from "~/outcome/fx/applyLockOutcomeFx";
import { resolveLockOutcomeFx } from "~/outcome/fx/resolveLockOutcomeFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	configFn,
	locationFn,
	lockFn,
	poolFn,
	spawnOwnerFx,
} from "./LineSelectionLock.test/fixture";

it("rejects Lock in fixed Production even behind false gates and zero chance", () => {
	const config = configFn();
	const candidate = requireReactionLinesFn(config.items.source.reactions?.[0])[0];
	candidate.outcome = {
		type: "roll-set",
		sets: [
			{
				type: "roll",
				weight: 1,
				available: "condition:nighttime",
				roll: [
					{
						chance: 0,
						outcome: [
							{
								...lockFn(),
								available: "condition:nighttime",
							},
						],
					},
				],
			},
		],
	};
	config.items.source.production = {
		maxQueueSize: 1,
		lines: [
			{
				uid: "production:a",
				title: candidate.title,
				input: candidate.input,
				outcome: candidate.outcome,
				runtimeMs: {
					base: 100,
				},
				ui: "default",
			},
		],
	};
	const parsed = GameConfigSchema.safeParse(config);
	expect(parsed.success).toBe(false);
	if (!parsed.success)
		expect(parsed.error.issues).toContainEqual(
			expect.objectContaining({
				path: [
					"items",
					"source",
					"production",
					"lines",
					0,
					"outcome",
				],
				message: expect.stringContaining("weighted Line pool"),
			}),
		);
	delete config.items.source.production;
	Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* spawnOwnerFx();
			const result = yield* resolveOutcomeTableFx({
				definitions: owner.item,
				ownerItemId: owner.id,
				origin: locationFn(),
				outcome: requireReactionLinesFn(owner.item.reactions?.[0])[0].outcome!,
			}).pipe(Effect.result);
			expect(result._tag).toBe("Failure");
			if (result._tag === "Failure")
				expect(result.failure).toMatchObject({
					_tag: "OutcomeContextError",
					reason: "missing-line-selection",
				});
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("rechecks a retained Unlock for another Self, snapshot or configuration without bypassing its veto", () => {
	const config = configFn();
	const permit = config.items.source.conditions.find(({ uid }) => uid === "permit");
	if (permit === undefined) throw new Error("Expected dynamic Unlock fixture.");
	permit.root = {
		type: "group",
		uid: "permit:alternatives",
		title: "",
		operator: "or",
		children: [
			permit.root,
			{
				type: "group" as const,
				operator: "and" as const,
				uid: "self-ready",
				title: "Self ready",
				not: false,
				children: [
					{
						type: "counter",
						counterUid: "count",
						min: 1,
						minInclusive: true,
						maxInclusive: true,
						not: false,
					},
				],
			},
			{
				type: "group" as const,
				operator: "and" as const,
				uid: "later",
				title: "Later",
				not: false,
				children: [
					{
						type: "time",
						min: 800,
						max: 900,
						not: false,
					},
				],
			},
		],
	};
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			const partner = yield* spawnOwnerFx("partner", 2);
			const origin = locationFn();
			const runtime = yield* applyLockOutcomeFx({
				runtime: yield* readRuntimeFx(),
				outcome: {
					type: "lock",
					pool: poolFn(),
					lineUid: "a",
					unlockConditionUid: "permit",
				},
			});
			const owner = runtime.items.find(({ id }) => id === "owner");
			if (owner === undefined) throw new Error("Expected locked owner.");
			const selected = yield* selectItemLineFx({
				item: owner,
				type: "interval",
				origin,
				runtime,
				randomSeed: "retained-unlock",
			});
			if (selected.line === undefined || selected.unlockEvaluation === undefined)
				throw new Error("Expected retained false Unlock.");
			const props = {
				outcome: {
					type: "lock" as const,
					unlock: "permit",
				},
				selection: {
					pool: selected.pool,
					lineUid: selected.line.uid,
					unlockEvaluation: selected.unlockEvaluation,
				},
				definitions: owner.item,
				origin,
				subjectItemId: owner.id,
				subject: owner,
				contextRuntime: runtime,
			};
			const unchanged = yield* resolveLockOutcomeFx(props).pipe(
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(runtime),
				}),
			);
			expect(unchanged).toEqual({
				type: "lock",
				pool: selected.pool,
				lineUid: "a",
				unlockConditionUid: "permit",
			});
			const vetoed = yield* resolveLockOutcomeFx({
				...props,
				outcome: {
					...props.outcome,
					available: "condition:nighttime",
				},
			}).pipe(
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(runtime),
				}),
			);
			expect(vetoed).toBeUndefined();

			const otherSelf = yield* resolveLockOutcomeFx({
				...props,
				subjectItemId: partner.id,
				subject: {
					...partner,
					counters: {
						count: {
							value: 1,
						},
					},
				},
			}).pipe(
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(runtime),
				}),
			);
			expect(otherSelf).toBeUndefined();
			const later = yield* resolveLockOutcomeFx(props).pipe(
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed({
						...runtime,
						time: 850,
					}),
				}),
			);
			expect(later).toBeUndefined();

			const currentConfig = yield* GameConfigFx;
			const missingReference = yield* resolveLockOutcomeFx(props).pipe(
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(runtime),
				}),
				Effect.provideService(GameConfigFx, {
					...currentConfig,
					itemById: new Map(
						[
							...currentConfig.itemById,
						].filter(([uid]) => uid !== "output"),
					),
				}),
				Effect.result,
			);
			expect(missingReference._tag).toBe("Failure");
			if (missingReference._tag === "Failure")
				expect(missingReference.failure).toMatchObject({
					_tag: "ItemNotFoundError",
					itemUid: "output",
				});
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
