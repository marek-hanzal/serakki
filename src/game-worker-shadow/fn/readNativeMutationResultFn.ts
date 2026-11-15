import { Result } from "effect";
import { z } from "zod";
import { match, P } from "ts-pattern";
import { fromRuntimeItemFn } from "~/game-persistence/fn/fromRuntimeItemFn";
import { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { GameWorkerShadowIntent } from "~/game-worker-shadow/type/GameWorkerShadowIntent";

const modificationSchema = z.object({
	result: z.unknown(),
	transition: z.unknown(),
});
const placementSchema = z.object({
	spawn: z.tuple([
		RuntimeItemSchema,
	]),
});
const contactSchema = z.object({
	event: z.unknown(),
	sourceBefore: RuntimeItemSchema,
	targetBefore: RuntimeItemSchema,
	sourceAfter: RuntimeItemSchema.optional(),
	targetAfter: RuntimeItemSchema.optional(),
});

/** Normalizes the exact store receipt to the functional core channel, never a reconstructed result. */
export const readNativeMutationResultFn = (
	operation: GameWorkerShadowIntent["op"] | "internal.applyReceive",
	receipt: unknown,
): Result.Result<unknown, string> => {
	const modification = modificationSchema.safeParse(receipt);
	if (!modification.success) return Result.fail("Missing canonical modification receipt.");
	const value = modification.data.result;
	return match(operation)
		.returnType<Result.Result<unknown, string>>()
		.with(
			P.union(
				"game.start",
				"studio.resetSpace",
				"simulation.advance",
				"session.preferences",
				"cheat.setWorldTime",
				"interaction.release",
			),
			() => Result.succeed(null),
		)
		.with("cheat.spawnItem", () => {
			const placement = placementSchema.safeParse(value);
			return placement.success
				? Result.succeed(fromRuntimeItemFn(placement.data.spawn[0]))
				: Result.fail("Missing exact spawned Item receipt.");
		})
		.with("cheat.removeItem", () => {
			const item = RuntimeItemSchema.safeParse(value);
			return item.success
				? Result.succeed(fromRuntimeItemFn(item.data))
				: Result.fail("Missing exact removed Item receipt.");
		})
		.with("internal.applyReceive", () => {
			const contact = contactSchema.safeParse(value);
			if (!contact.success) return Result.fail("Missing exact contact receipt.");
			const { event, sourceBefore, targetBefore, sourceAfter, targetAfter } = contact.data;
			return Result.succeed({
				event,
				sourceBefore: fromRuntimeItemFn(sourceBefore),
				targetBefore: fromRuntimeItemFn(targetBefore),
				...(sourceAfter === undefined
					? {}
					: {
							sourceAfter: fromRuntimeItemFn(sourceAfter),
						}),
				...(targetAfter === undefined
					? {}
					: {
							targetAfter: fromRuntimeItemFn(targetAfter),
						}),
			});
		})
		.otherwise(() => Result.succeed(value ?? null));
};
