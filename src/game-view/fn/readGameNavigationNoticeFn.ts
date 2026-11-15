import { isMatching, match, P } from "ts-pattern";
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
	readonly homeSpaceUid: number;
}): GameViewSchema.NavigationNotice | null => {
	const { runtime, previousRuntime, events } = transition;
	const navigation = events.find(
		isMatching({
			type: "current-space:changed",
		}),
	);
	const rebuilt =
		previousRuntime?.currentSpace === runtime.currentSpace &&
		previousRuntime.spaces.some((row) => row.id === runtime.currentSpace) &&
		events.some(
			isMatching({
				type: "space:reset",
				space: runtime.currentSpace,
			}),
		);
	if (navigation === undefined && !rebuilt) return previous;
	const destinationSpaceUid = runtime.spaces.find(
		(row) => row.id === runtime.currentSpace,
	)?.activeDef;
	if (destinationSpaceUid === undefined) return null;
	return match(navigation)
		.returnType<GameViewSchema.NavigationNotice | null>()
		.with(
			{
				destroyedSpaceUid: P.select(P.number),
			},
			(destroyedSpaceUid) => ({
				sequence: transition.sequence,
				reason: "destroyed",
				destroyedSpaceUid,
				destinationSpaceUid,
				home:
					runtime.currentSpace ===
					readSpaceInstanceIdFn({
						spaceUid: homeSpaceUid,
						spaces: runtime.spaces,
					}),
			}),
		)
		.otherwise(() =>
			rebuilt
				? {
						sequence: transition.sequence,
						reason: "rebuilt",
						destinationSpaceUid,
					}
				: null,
		);
};
