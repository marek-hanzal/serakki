import { Markdown } from "~/ui/ui/Markdown";

/** Shared immediate Order contract for Production help. */
export const OrderHelp = () => (
	<Markdown>
		{
			"### Order\n**Order** immediately starts **one** selected Production Line. Choose **Self** for the exact consumer subject, or one Item definition and a spatial reach. An Apply/Receive branch uses its actual Dragged or Target Item as Self. The **Production Line** picker lists the target's timed Lines with their recipe names, durations and exact identities.\n\nSelected Item tries matching physical Board Items from nearest to farthest, using a stable order for equal distances. The first idle candidate with passing Available and Run while Conditions and the complete recipe starts. Busy Items, unmet Conditions and missing material or Counter payment make it try the next candidate.\n\nA successful start pays all Counter costs and consumes the complete material cohort atomically, then creates already-paid work. A refused start changes nothing and retains no future request. Every Job completes in a later eligible simulation step, including zero-duration work. Blocked output retains the paid Job for later retry.\n\nIf captured Self was removed or replaced, Self Order does nothing; it never starts its successor. If no queried candidate can start, the complete Outcome attempt rolls back. A waiting Reaction tries again under its normal policy, while an Interval tries again at its next pulse. A later blocked sibling also rolls back a provisional start; it does not search for another candidate. An earlier Order does not produce inputs for a later sibling in the same attempt. After commit, cancelling paid work is an independent action without refunds."
		}
	</Markdown>
);
