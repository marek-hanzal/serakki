import type { z } from "zod";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { StudioSearchCombobox } from "~studio/studio-control/ui/StudioSearchCombobox";
import { Map as MapIcon } from "lucide-react";

/** Selects a reusable space identity without claiming exclusive use of its layout. */
export const SpaceSelector = ({
	spaces,
	value,
	onChangeFn,
	error,
	description,
	density = "default",
	disabled = false,
	label = "Space",
}: {
	readonly spaces: readonly z.infer<typeof SpaceSchema>[];
	readonly value: number;
	readonly onChangeFn: (uid: number) => void;
	readonly error?: string;
	readonly description?: string;
	readonly density?: "default" | "compact";
	readonly disabled?: boolean;
	readonly label?: string;
}) => {
	const options = spaces.map((space) => ({
		id: space.uid,
		label: space.title,
		meta: `${space.width} × ${space.height} · ${space.width * space.height - space.mask.length} cells · ${space.board.length} Items`,
		terms: [
			space.title,
			space.uid,
		],
	}));

	return (
		<StudioSearchCombobox
			onClearFn={() => onChangeFn(0)}
			density={density}
			disabled={disabled}
			label={label}
			labelVisible={density !== "compact"}
			placeholder={density === "compact" ? label : "Search spaces..."}
			emptyLabel="No matching spaces"
			emptyIcon={MapIcon}
			emptyDescription="Create a Space in Game → Spaces, then return here to choose it."
			displaySelectedLabel
			value={value}
			error={error}
			onChangeFn={onChangeFn}
			options={options}
			description={
				density === "compact"
					? undefined
					: (description ?? options.find((option) => option.id === value)?.meta)
			}
			renderPreviewFn={() => <MapIcon className="size-5 text-accent" />}
		/>
	);
};
