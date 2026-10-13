import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

/** Follows only the occupant left in the removed Board item's cell by this commit. */
export const readItemDetailSuccessorFn = (
	transition: CommittedTransitionSchema.Type,
	removed: RuntimeItemSchema.Type,
): string | undefined => {
	const previous = transition.previousRuntime?.items.find((item) => item.id === removed.id);
	const location = removed.location.scope === "board" ? removed.location : previous?.location;
	if (location?.scope !== "board") return undefined;
	return transition.runtime.items.find(
		(item) =>
			item.location.scope === "board" &&
			item.location.space === location.space &&
			item.location.position.x === location.position.x &&
			item.location.position.y === location.position.y,
	)?.id;
};
