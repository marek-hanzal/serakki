import { Effect } from "effect";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { TimeSchema } from "~/game-value/schema/TimeSchema";
import { resolveModValueFx } from "~/influence/fx/resolveModValueFx";

export namespace resolveProductionDurationFx {
	export interface Props extends Omit<resolveModValueFx.Props, "unitsPerValue"> {
		readonly runtime: RuntimeSchema.Type;
	}
}

/** An unrepresentable duration admits no new work. */
export const resolveProductionDurationFx = Effect.fnUntraced(function* ({
	runtime,
	...context
}: resolveProductionDurationFx.Props) {
	if (!context.value.influences?.length) return context.value.base;
	const duration = yield* resolveModValueFx(context).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
	const result = TimeSchema.safeParse(Math.max(0, duration));
	return result.success ? result.data : undefined;
});
