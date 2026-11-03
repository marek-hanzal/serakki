import { Context, Effect } from "effect";
import type { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeCheckResultSchema } from "~/game-runtime/schema/RuntimeCheckResultSchema";

/** Session-owned validation evidence; unknown baselines always require full checks. */
export class RuntimeValidationFx extends Context.Service<
	RuntimeValidationFx,
	{
		readonly checkFx: (props: {
			readonly runtime: RuntimeSchema.Type;
			readonly previousRuntime?: RuntimeSchema.Type;
		}) => Effect.Effect<RuntimeCheckResultSchema.Type, never, GameConfigFx>;
	}
>()("RuntimeValidationFx") {}
