import { Effect } from "effect";
import type { z } from "zod";
import { Skb3 } from "../../../../../@game/src/engine-worker/constant/Skb3";
import { loadNativeGameEngineFx } from "../../../../../@game/src/engine-worker/fx/loadNativeGameEngineFx";
import { EngineReadReplySchema } from "../../../../../@game/src/engine-worker/schema/EngineReadReplySchema";
import type { RuntimeInstancesInputSchema } from "../../../../../@game/src/engine-worker/schema/RuntimeInstancesInputSchema";
import { RuntimeInstancesSchema } from "../../../../../@game/src/engine-worker/schema/RuntimeInstancesSchema";
import { prepareGameConfigFn } from "../../../../../@game/src/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "../../../../../@game/src/game-config/fn/readCoreGameConfigFn";
import { GameConfigSchema } from "../../../../../@game/src/game-config/schema/GameConfigSchema";
import type { GameRandomStateSchema } from "../../../../../@game/src/game-random/schema/GameRandomStateSchema";

// The native instance projection carries definition UIDs; Game attaches display titles.
const InstancesReplySchema = EngineReadReplySchema.extend({
	value: RuntimeInstancesSchema.extend({
		instances: RuntimeInstancesSchema.shape.instances.element
			.omit({
				title: true,
			})
			.array(),
	}),
});

/** Compiles an authored test world into a fresh native Session with a fixed seed. */
export const openSessionFx = (
	authored: z.input<GameConfigSchema>,
	random: GameRandomStateSchema.Type,
	addon: string,
) =>
	Effect.gen(function* () {
		const config = prepareGameConfigFn(GameConfigSchema.parse(authored));
		const binding = yield* loadNativeGameEngineFx(addon);
		const engine = binding.createFn(
			binding.encodeFn({
				config: readCoreGameConfigFn(config),
				preferences: {
					simpleMode: false,
				},
				initial: {
					kind: "new",
					random,
				},
			}),
		);
		return {
			binding,
			engine,
			config,
			readInstancesFn: (payload: z.input<typeof RuntimeInstancesInputSchema>) =>
				InstancesReplySchema.parse(
					binding.decodeFn(
						engine.query(
							binding.encodeFn({
								op: Skb3.Query["item.instances"],
								payload,
							}),
						),
					),
				).value.instances,
		};
	});
