import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { RuntimeInvalidError } from "~/game-runtime/error/RuntimeInvalidError";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { advanceSpaceSchedulesFx } from "~/space/fx/advanceSpaceSchedulesFx";
import { settleReactionsFx } from "~/reaction/fx/settleReactionsFx";

import { useGameFx } from "~test/support/useGameFx";
import { configFn, initializeFx, globalRoom } from "./SpaceExecution.test/fixture";

// Bypassing authored admission must never turn an invalid Space consumer into an ordinary gate result.
it("rejects forbidden Space logic at engine validation and consumer entry with exact diagnostic paths", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const runtime = yield* initializeFx(false);
			const config = yield* GameConfigFx;
			const original = config.spaces.find(({ uid }) => uid === "room");
			if (original === undefined) throw new Error("Missing room");
			const interval = original.interval?.[0];
			if (interval === undefined) throw new Error("Missing timer pool");
			const invalid = {
				...original,
				conditions: [
					...timeConditions.conditions,
					{
						uid: "invalid",
						title: "Invalid",
						root: {
							type: "group" as const,
							operator: "and" as const,
							uid: "invalid",
							title: "Invalid",
							not: false,
							children: [
								{
									type: "in-space" as const,
									spaceUid: "room",
									not: false,
								},
								{
									type: "counter" as const,
									counterUid: "fuel",
									min: 1,
									minInclusive: true,
									maxInclusive: true,
									not: false,
								},
							],
						},
					},
				],
				interval: [
					{
						...interval,
						type: "sequence" as const,
						outcome: [
							{
								type: "remove" as const,
							},
						],
					},
				],
			};
			const injected = {
				...config,
				spaces: config.spaces.map((space) => (space.uid === "room" ? invalid : space)),
			};
			const state = runtime.spaceExecutionByInstance?.[globalRoom];
			if (state === undefined) throw new Error("Missing room state");
			const checkFx = <A, E, R>(action: Effect.Effect<A, E, R>) =>
				Effect.gen(function* () {
					const result = yield* action.pipe(
						Effect.provideService(GameConfigFx, injected),
						Effect.result,
					);
					expect(Result.isFailure(result)).toBe(true);
					if (
						!Result.isFailure(result) ||
						!(result.failure instanceof RuntimeInvalidError)
					)
						throw new Error("Missing engine invariant failure");
					expect(result.failure.result.issues).toEqual(
						expect.arrayContaining([
							expect.objectContaining({
								type: "space:execution",
								space: globalRoom,
								spaceUid: "room",
								reason: "unsupported-rule",
								definitionPath: [
									"conditions",
									original.conditions.length,
									"root",
									"children",
									0,
								],
							}),
							expect.objectContaining({
								reason: "unsupported-rule",
								definitionPath: [
									"conditions",
									original.conditions.length,
									"root",
									"children",
									1,
								],
							}),
							expect.objectContaining({
								reason: "unsupported-outcome",
								definitionPath: [
									"interval",
									0,
									"outcome",
									0,
								],
							}),
						]),
					);
				});
			yield* checkFx(
				assertRuntimeFx({
					runtime,
				}),
			);
			yield* checkFx(
				advanceSpaceSchedulesFx({
					runtime,
					stepStart: runtime,
				}),
			);
			yield* checkFx(settleReactionsFx(runtime));
		}).pipe(
			useGameFx({
				config: configFn(),
			}),
		),
	);
});
