import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";

/** Keeps only the latest live navigation explanation; ordinary navigation retires it. */
export const readGameNavigationNoticeFn = ({
	transition,
	previous,
	homeSpaceUid,
}: {
	readonly transition: CommittedTransitionSchema.Type;
	readonly previous: GameViewSchema.NavigationNotice | null;
	readonly homeSpaceUid: string;
}): GameViewSchema.NavigationNotice | null => {
	const { runtime, previousRuntime, events } = transition;
	const navigation = events.find((event) => event.type === "current-space:changed");
	const rebuilt =
		previousRuntime?.currentSpace === runtime.currentSpace &&
		Object.hasOwn(previousRuntime.spaceUidByInstance, runtime.currentSpace) &&
		events.some(
			(event) => event.type === "space:reset" && event.space === runtime.currentSpace,
		);
	if (navigation === undefined && !rebuilt) return previous;
	const destinationSpaceUid = runtime.spaceUidByInstance[runtime.currentSpace];
	if (destinationSpaceUid === undefined) return null;
	if (navigation?.destroyedSpaceUid !== undefined)
		return {
			sequence: transition.sequence,
			reason: "destroyed",
			destroyedSpaceUid: navigation.destroyedSpaceUid,
			destinationSpaceUid,
			home:
				runtime.currentSpace ===
				readSpaceInstanceIdFn({
					spaceUid: homeSpaceUid,
				}),
		};
	return rebuilt
		? {
				sequence: transition.sequence,
				reason: "rebuilt",
				destinationSpaceUid,
			}
		: null;
};
