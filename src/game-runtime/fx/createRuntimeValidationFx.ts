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
					const result = yield* checkRuntimeFx({
						runtime,
						baseline,
					});
					if (result.issues.length === 0) {
						// Item-local proofs survive other successful worlds under this exact Config; weak entries retain no Item history.
						const validatedItems =
							baseline?.validatedItems ?? new WeakSet<RuntimeItemSchema.Type>();
						const previousItems = baseline?.runtime.items;
						if (previousItems !== runtime.items)
							for (let index = 0; index < runtime.items.length; index += 1) {
								const item = runtime.items[index];
								if (previousItems?.[index] !== item) validatedItems.add(item);
							}
						validated.set(runtime, {
							runtime,
							config,
							validatedItems,
						});
					}
					return result;
				}),
		} satisfies RuntimeValidationFx["Service"];
	});
