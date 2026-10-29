import { Effect } from "effect";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import type { BoardLighting } from "~/game-scene/service/BoardLighting";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { updateActorShadowsFx } from "~/tile-rendering/fx/updateActorShadowsFx";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import { readAtmosphereLightingFn } from "~/atmosphere/fn/readAtmosphereLightingFn";

/** One bounded visible time drives ground, atmosphere and all retained cast-shadow faces. */
export const createBoardLightingFx = Effect.fn("createBoardLightingFx")(function* ({
	time,
	readLightingFn,
	applyLightingFx,
}: {
	readonly time: GameTimeSchema.Type;
	readonly readLightingFn: () => AtmosphereLightingSchema.Type | undefined;
	readonly applyLightingFx: (lighting: AtmosphereLighting) => Effect.Effect<void>;
}) {
	const driver = yield* AnimationDriver;
	const store = yield* MainActorStore;
	const context = yield* Effect.context<never>();
	const runSyncFn = Effect.runSyncWith(context);
	let visible = time;
	let target = time;
	let profile = readLightingFn();
	let current = readAtmosphereLightingFn(profile, time);
	let animation: AnimationDriver.Control | undefined;
	let generation = 0;
	let closed = false;
	const refreshFx = Effect.gen(function* () {
		if (closed) return;
		current = readAtmosphereLightingFn(profile, visible);
		yield* applyLightingFx(current);
		for (const actor of store.actors.values())
			yield* updateActorShadowsFx(actor, actor.shadowLift, current.shadows);
		for (const actor of store.exitingActors)
			yield* updateActorShadowsFx(actor, actor.shadowLift, current.shadows);
	});
	yield* refreshFx;
	return {
		readFn: () => current.shadows,
		refreshFx,
		setTimeFx: Effect.fnUntraced(function* (next: GameTimeSchema.Type) {
			const settings = readLightingFn();
			if (closed || (next === target && settings === profile)) return;
			const replaced = settings !== profile;
			profile = settings;
			target = next;
			const ownGeneration = ++generation;
			if (animation !== undefined) yield* animation.stopFx;
			animation = undefined;
			// Fixed color/pose can still carry a moving mask; every sample uses the same bounded clock.
			const moving =
				profile?.type === "cycle" ||
				(profile?.type === "fixed" &&
					profile.variation.strength > 0 &&
					profile.variation.cycles > 0);
			if (!moving || replaced) {
				visible = next;
				yield* refreshFx;
				return;
			}
			const distance = (next - visible + 1440) % 1440;
			animation = yield* driver.startTweenFx({
				curve: {
					kind: "linear",
				},
				durationMs: 100,
				from: visible,
				to: visible + distance,
				onUpdateFn: (value) => {
					if (closed || generation !== ownGeneration) return;
					visible = value % 1440;
					runSyncFn(refreshFx);
				},
			});
		}),
		closeFx: Effect.gen(function* () {
			if (closed) return;
			closed = true;
			generation += 1;
			if (animation !== undefined) yield* animation.stopFx;
		}),
	} satisfies BoardLighting;
});
