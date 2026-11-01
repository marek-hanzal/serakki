import { Markdown } from "~/ui/ui/Markdown";

/** Shared Drop contract for Item and Space Line authoring. */
export const DropHelp = () => (
	<Markdown>
		{
			"### Targeted Drop\n**Target** chooses None, Position, Query or Space for ordinary Item creation. Position addresses coordinates in a global Space. Query captures the nearest matching Board Item from the action's actual origin, independently of the placement anchor; equal distances use Y, X, then identity. Space captures one matching Item in an initialized global Space using Y, X and identity without relative distance. An uninitialized room has no target. Standard Item or Group selectors choose the population, never a display name as a runtime identity.\n\nThe entire quantity must fit before only its first newly placed identity attempts ordinary Merge with the addressed target. Full Board rejects even if Merge could free a cell. No matching rule means successful ordinary spawn. Remaining siblings stay ordinary Items and do not retry; separate Drop Outcomes still run. No Swap is implied.\n\nAn Item target must keep its exact identity, definition and cell until application. Missing, moved or replaced targets block the whole attempt; another occupant or match never substitutes. A rejected selected Merge also rolls back siblings, payments and earlier Outcomes. A waiting Reaction resolves a fresh target on its normal retry. Conditions use each Merge participant's true location and Self namespace. Coordinate targets address their current occupant; an empty cell does not self-merge. Self relocation, Drop Random and Inventory ownership keep their separate controls and behavior. Save publishes this Line draft; Discard restores the saved form."
		}
	</Markdown>
);
