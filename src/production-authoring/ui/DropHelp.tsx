import { Markdown } from "~/ui/ui/Markdown";

/** Drop contract for Item Outcome authoring. */
export const DropHelp = () => (
	<Markdown>
		{
			"### Positioned Drop\n**Target** chooses None or Position for ordinary Item creation. Position addresses coordinates in a global Space and reads that cell's current occupant when applied. A missing room initializes transactionally through ordinary Space admission.\n\nThe entire quantity must fit before only its first newly placed identity attempts ordinary Apply/Receive with the addressed target. Full Board rejects even if Apply/Receive could free a cell. No matching rule means successful ordinary spawn. Remaining siblings stay ordinary Items and do not retry; separate Drop Outcomes still run. No Swap is implied.\n\nCoordinate targets address their current occupant; an empty cell does not trigger an interaction. Self relocation, Drop Random and Inventory ownership keep their separate controls and behavior. Save publishes this draft; Discard restores the saved form."
		}
	</Markdown>
);
