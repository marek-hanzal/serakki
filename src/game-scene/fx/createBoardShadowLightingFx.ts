import { Effect } from "effect";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import type { BoardShadowLighting } from "~/game-scene/service/BoardShadowLighting";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { readArtworkShadowLightingFn } from "~/tile-rendering/fn/readArtworkShadowLightingFn";
import { updateActorShadowsFx } from "~/tile-rendering/fx/updateActorShadowsFx";
import type { PixiScenePalette } from "~/tile-rendering/type/PixiScenePalette";

/** Retargets one finite linear tween from the visible time to the newest committed time. */
export const createBoardShadowLightingFx = Effect.fn("createBoardShadowLightingFx")(function* ({
	time,
	readPaletteFn,
}: {
	readonly time: GameTimeSchema.Type;
	readonly readPaletteFn: () => Pick<PixiScenePalette, "shadow" | "nightShadow">;
}) {
	const driver = yield* AnimationDriver;
	const store = yield* MainActorStore;
	const context = yield* Effect.context<never>();
	const runSyncFn = Effect.runSyncWith(context);
	let visible = time;
	let target = time;
	let current = readArtworkShadowLightingFn(time, readPaletteFn());
	let animation: AnimationDriver.Control | undefined;
	let generation = 0;
	let closed = false;
	const refreshFx = Effect.gen(function* () {
		if (closed) return;
		current = readArtworkShadowLightingFn(visible, readPaletteFn());
		for (const actor of store.actors.values())
			yield* updateActorShadowsFx(actor, actor.shadowLift, current);
		for (const actor of store.exitingActors)
			yield* updateActorShadowsFx(actor, actor.shadowLift, current);
	});
	return {
		readFn: () => current,
		refreshFx,
		setTimeFx: Effect.fnUntraced(function* (next: GameTimeSchema.Type) {
			if (closed || next === target) return;
			target = next;
			const ownGeneration = ++generation;
			if (animation !== undefined) yield* animation.stopFx;
			// Unwrap only this segment: 23:59 → 00:00 moves forward, with no unbounded day counter.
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
	} satisfies BoardShadowLighting;
});
