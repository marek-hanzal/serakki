import { Effect } from "effect";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";

/** Marks one request protected only after it acquires the canonical write lock. */
export const protectGameWorkerCommitFx = <Value, Error, Requirements>(
	effect: Effect.Effect<Value, Error, Requirements>,
	onCommitFn: () => boolean,
) =>
	Effect.gen(function* () {
		const store = yield* RuntimeStoreFx;
		const protectedStore: RuntimeStoreFx.Service = {
			...store,
			modifyEffectFx: (updateFx) => store.modifyEffectFx(updateFx, onCommitFn),
		};
		return yield* effect.pipe(Effect.provideService(RuntimeStoreFx, protectedStore));
	});
