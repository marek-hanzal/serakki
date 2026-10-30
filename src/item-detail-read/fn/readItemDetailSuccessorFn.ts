import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

/** Follows an explicit sleeping successor, or the occupant left by permanent Board retirement. */
export const readItemDetailSuccessorFn = (
	transition: CommittedTransitionSchema.Type,
	removed: RuntimeItemSchema.Type,
): string | undefined => {
	let current = transition.runtime.items.find((item) => item.id === removed.id);
	if (current?.location.scope === "stack") {
		const seen = new Set<string>();
		while (current?.location.scope === "stack" && !seen.has(current.id)) {
			seen.add(current.id);
			const ownerItemId: string = current.location.ownerItemId;
			current = transition.runtime.items.find((item) => item.id === ownerItemId);
		}
		return current?.location.scope === "board" ? current.id : undefined;
	}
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
