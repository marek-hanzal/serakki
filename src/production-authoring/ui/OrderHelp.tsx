import { Markdown } from "~/ui/ui/Markdown";

/** The same queue contract is explained beside the fields and in Item/Space page help. */
export const OrderHelp = () => (
	<Markdown>
		{
			"### Order\n**Order** queues **one** selected Production through the same admission as the player. Choose **Self** for the exact consumer subject, or one Item definition and a spatial reach. An Apply/Receive branch uses its actual Dragged or Target Item as Self. A Space has no Self Item. The Production picker lists bound uses of the selected target, with their Line names, durations and exact identities. Several Productions can share one Line.\n\nSelected Item tries matching physical Board Items from nearest to farthest, using a stable order for equal distances. It accepts the first candidate whose normal queue admission succeeds. Full queues, unavailable Conditions and an unaffordable Counter cost make it try the next candidate.\n\nMissing materials can wait in the ordinary queue. Counter affordability is checked when queued; payment happens once when work starts. Normal Production processing owns delivery, start and completion. Order succeeds when the request is accepted. It does not finish the recipe or wait for it.\n\nIf the captured Self has been removed or replaced, Self Order does nothing; it never orders the successor. If no queried candidate accepts, the complete attempt rolls back, including consumed inputs and earlier Outcomes. A waiting Reaction tries again under its normal policy. A later blocked Outcome also rolls back a provisionally accepted Order; it does not search for another candidate. After the attempt commits, cancelling that Production is an independent action and does not return the Reaction's consumed order ticket."
		}
	</Markdown>
);
