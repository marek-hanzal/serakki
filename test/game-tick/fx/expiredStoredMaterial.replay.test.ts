import { constantConditions } from "~test/condition/support/constantConditions";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { Effect, Random } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	config,
	state,
	expireStoredMaterialFx,
	replaceBlockerWithFreshMaterialFx,
} from "~test/production-input/fx/expiredStoredMaterial.test/fixture";

it("keeps blocked expiry and delivery ownership identical across elapsed batching", () => {
	const variant = GameConfigSchema.parse({
		...config,
		items: {
			...config.items,
			food: {
				...constantConditions,
				...config.items.food,
				lifetime: {
					...config.items.food.lifetime,
					durationMs: 500,
				},
			},
		},
	});
	const results = [
		[
			100,
			100,
			100,
			100,
			100,
		],
		[
			200,
			300,
		],
		[
			500,
		],
	].map((steps) => {
		let identity = 0;
		return Effect.runSync(
			Effect.gen(function* () {
				yield* expireStoredMaterialFx;
				yield* replaceBlockerWithFreshMaterialFx;
				yield* enqueueLineFx({
					ownerItemId: "owner",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "work",
					}),
				});
				for (const elapsedMs of steps) {
					yield* advanceRuntimeElapsedFx({
						elapsedMs,
					});
					expect(
						(yield* checkRuntimeFx({
							runtime: yield* readRuntimeFx(),
						})).issues,
					).toEqual([]);
				}
				return yield* readRuntimeFx();
			}).pipe(
				useGameFx({
					config: variant,
					state,
				}),
				Random.withSeed("expired-input-batching"),
				Effect.provideService(
					RuntimeIdentityFx,
					Effect.sync(() => `expiry:${identity++}`),
				),
			),
		);
	});
	expect(results[1]).toEqual(results[0]);
	expect(results[2]).toEqual(results[0]);
});
