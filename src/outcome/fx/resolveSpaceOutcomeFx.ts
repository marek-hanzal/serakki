import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { Effect } from "effect";
import { OutcomeContextError } from "~/outcome/error/OutcomeContextError";
import { match } from "ts-pattern";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";

export const resolveSpaceOutcomeFx = Effect.fnUntraced(function* ({
	outcome,
	ownerItemId,
}: {
	readonly ownerItemId?: RuntimeIdSchema.Type;
	readonly outcome: Extract<
		OutcomeSchema.Type,
		{
			type: "space";
		}
	>;
}) {
	const runtime = yield* readRuntimeFx();

	return yield* match(outcome.space)
		.with("previous", () => {
			const space = runtime.previousSpace;
			return Effect.succeed(
				space === undefined
					? undefined
					: ({
							type: "space",
							space,
						} satisfies ResolvedOutcome.Space),
			);
		})
		.with(
			{
				type: "inventory",
			},
			({ spaceUid }) =>
				ownerItemId === undefined
					? Effect.fail(
							new OutcomeContextError({
								reason: "missing-self",
							}),
						)
					: Effect.succeed({
							type: "inventory",
							ownerItemId,
							spaceUid,
						} satisfies ResolvedOutcome.Inventory),
		)
		.with(
			{
				type: "space",
			},
			({ spaceUid }) =>
				Effect.succeed({
					type: "space",
					spaceUid,
				} satisfies ResolvedOutcome.Space),
		)
		.exhaustive();
});
