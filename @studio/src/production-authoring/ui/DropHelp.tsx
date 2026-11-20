import { Markdown } from "~/primitive/ui/Markdown";

/** Drop contract for Item Outcome authoring. */
export const DropHelp = () => (
	<Markdown>
		{
			"### Positioned Drop\n**Target** chooses None or Position for ordinary Item creation. Position sets the placement anchor in a global Space. An occupied anchor uses the nearest free cells. A missing room initializes transactionally through ordinary Space admission.\n\nThe entire quantity must fit. Failed placement or a later blocked Outcome rolls back the complete attempt, including new Items and destination initialization.\n\nDrop only creates and places Items. Use a conditional Interval to check their presence at its next pulse. Self relocation, Drop Random and Inventory ownership keep their separate controls and behavior. Save publishes this draft; Discard restores the saved form."
		}
	</Markdown>
);
