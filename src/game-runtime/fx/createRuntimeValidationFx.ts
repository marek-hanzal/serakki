import { Effect } from "effect";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeValidationFx } from "~/game-runtime/context/RuntimeValidationFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";

/** Weak evidence never retains history, marks a failed draft valid, or crosses session/config admission. */
export const createRuntimeValidationFx = () =>
	Effect.sync(() => {
		const validated = new WeakMap<
			RuntimeSchema.Type,
			checkRuntimeFx.Baseline & {
				readonly validatedItems: WeakSet<RuntimeItemSchema.Type>;
			}
		>();
		return {
			checkFx: ({ runtime, previousRuntime }) =>
				Effect.gen(function* () {
					const config = yield* GameConfigFx;
					const previous =
						previousRuntime === undefined ? undefined : validated.get(previousRuntime);
					const baseline = previous?.config === config ? previous : undefined;
					validated.delete(runtime);
					return yield* checkRuntimeFx({
						runtime,
						baseline,
						onValidItemsFn: (items) => {
							// Item-local proofs survive other successful worlds under this exact Config; weak entries retain no Item history.
							const validatedItems =
								baseline?.validatedItems ?? new WeakSet<RuntimeItemSchema.Type>();
							for (const item of items) validatedItems.add(item);
							validated.set(runtime, {
								runtime,
								config,
								validatedItems,
							});
						},
					});
				}),
		} satisfies RuntimeValidationFx["Service"];
	});
