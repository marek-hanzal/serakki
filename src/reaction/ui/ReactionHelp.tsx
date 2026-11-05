import { Markdown } from "~/ui/ui/Markdown";

export const ReactionHelp = {
	title: "Reactions",
	content: (
		<Markdown>
			{
				"A Reaction watches one **Condition** and chooses from its own **Lines**. Open **View lines** to create the recipes it can run.\n\nFor example, **Open when the lever is pulled** can watch for the pulled lever nearby and run a Line that opens the door. If the action is blocked, the Reaction keeps waiting while the lever stays pulled. Once it succeeds, keeping the lever pulled does not open the door again. The Condition must be observed false before it can run again. A newly created Item can begin waiting immediately when its Condition is already true.\n\nEach waiting period gets **at most one attempt per simulation tick**. Each candidate owns an optional Available Condition; the chosen Line supplies its inputs and Outcomes. An unavailable Line, missing inputs or a blocked Outcome leaves the Reaction waiting for a later update. A **successful result or no-op** finishes it: no-op means the action was accepted but changed nothing. If the Condition turns false, waiting stops and the Reaction is ready for the next true period. Reactions do not use the Production queue or add a work timer.\n\nAdd at least one Line to the pool. **Weight** controls the relative chance among available Lines. A weight of 3 is three times as likely as 1.\n\nThe selected Line and all of its Outcomes settle in that same tick. Their changes can trigger other Reactions in that tick too. Each waiting period gets at most one attempt per tick; observing false and then true opens a new period. Counter-bound Influences settle afterward. If a changed bound clips a value, a Reaction watching that value sees the change in the following tick.\n\nSaved games keep both waiting and completed states. Loading resumes a waiting Reaction; a completed Reaction does not replay while its Condition stays true. A fresh identity starts with its own state.\n\nUse **Create reaction** to add a Reaction, then **View lines → Create Line** to add candidates. Duplicating a Reaction copies its recipes with fresh identities. You can leave fields incomplete while editing; Save checks the complete Item."
			}
		</Markdown>
	),
};
