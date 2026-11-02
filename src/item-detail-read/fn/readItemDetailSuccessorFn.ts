import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { match } from "ts-pattern";

/** Reads the occupant left by permanent Board retirement. */
export const readItemDetailSuccessorFn = (
	transition: CommittedTransitionSchema.Type,
	removed: RuntimeItemSchema.Type,
): string | undefined => {
	const previous = transition.previousRuntime?.items.find((item) => item.id === removed.id);
	const location = match(removed.location)
		.with(
			{
				scope: "board",
			},
			(location) => location,
		)
		.otherwise(() =>
			match(previous?.location)
				.with(
					{
						scope: "board",
					},
					(location) => location,
				)
				.otherwise(() => undefined),
		);
	if (location === undefined) return undefined;
	return transition.runtime.items.find((item) =>
		match(item.location)
			.with(
				{
					scope: "board",
				},
				(candidate) =>
					candidate.space === location.space &&
					candidate.position.x === location.position.x &&
					candidate.position.y === location.position.y,
			)
			.otherwise(() => false),
	)?.id;
};
