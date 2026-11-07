import { match, P } from "ts-pattern";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { GameDetailSubject } from "~/game-view/type/GameDetailSubject";
import { readItemDetailRemovalFn } from "~/item-detail-read/fn/readItemDetailRemovalFn";
import { readItemDetailSuccessorFn } from "~/item-detail-read/fn/readItemDetailSuccessorFn";

/** Retains one exact removal while views are throttled; no projection or history grows per commit. */
export const followGameDetailSubjectFn = ({
	subject,
	transition,
}: {
	readonly subject: GameDetailSubject;
	readonly transition: CommittedTransitionSchema.Type;
}): GameDetailSubject => {
	return match(subject)
		.returnType<GameDetailSubject>()
		.with(
			{
				kind: "instance",
				itemId: P.select(),
			},
			(itemId) => {
				const removal = readItemDetailRemovalFn(transition, itemId);
				if (removal === undefined) return subject;
				const successor = readItemDetailSuccessorFn(transition, removal.snapshot);
				return successor === undefined
					? {
							kind: "removed",
							snapshot: removal.snapshot,
							removedAtSequence: transition.sequence,
						}
					: {
							kind: "instance",
							itemId: successor,
						};
			},
		)
		.otherwise(() => subject);
};
