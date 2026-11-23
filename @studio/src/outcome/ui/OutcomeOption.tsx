import { StudioCollectionOption } from "~studio/studio-control/ui/StudioCollectionOption";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { readOutcomePresentationFn } from "~studio/outcome/fn/readOutcomePresentationFn";
import { OutcomeChips } from "~studio/outcome/ui/OutcomeChips";

/** Renders the parent's authored projection without resolving labels or requirements itself. */
export const OutcomeOption = ({
	label,
	entries,
	items,
	summary,
}: {
	readonly label: string;
	readonly entries: readonly readOutcomePresentationFn.Output[];
	readonly items: GameConfig["itemById"];
	readonly summary?: string;
}) => (
	<StudioCollectionOption
		label={label}
		details={
			summary === undefined ? undefined : (
				<span className="text-xs text-subtle">{summary}</span>
			)
		}
	>
		<OutcomeChips
			entries={entries}
			items={items}
		/>
	</StudioCollectionOption>
);
