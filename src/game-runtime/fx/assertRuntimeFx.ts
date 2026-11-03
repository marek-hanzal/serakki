import { Effect, Option } from "effect";

import { RuntimeInvalidError } from "~/game-runtime/error/RuntimeInvalidError";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { checkRuntimeFx } from "./checkRuntimeFx";
import { RuntimeValidationFx } from "~/game-runtime/context/RuntimeValidationFx";

interface AssertRuntimeProps {
	runtime: RuntimeSchema.Type;
	previousRuntime?: RuntimeSchema.Type;
}

/**
 * Fails when one candidate runtime violates any explicit runtime rule.
 */
export const assertRuntimeFx = Effect.fnUntraced(function* ({
	runtime,
	previousRuntime,
}: AssertRuntimeProps) {
	const validation = yield* Effect.serviceOption(RuntimeValidationFx);
	const result = yield* Option.isSome(validation)
		? validation.value.checkFx({
				runtime,
				previousRuntime,
			})
		: checkRuntimeFx({
				runtime,
			});

	if (result.issues.length > 0) {
		return yield* Effect.fail(
			new RuntimeInvalidError({
				result,
			}),
		);
	}

	return runtime;
});
