import type { AtmosphereSchema } from "~/atmosphere/schema/AtmosphereSchema";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { CloudSun } from "lucide-react";

/** Selects one reusable Atmosphere without copying its definition into the consumer. */
export const AtmosphereSelector = ({
	atmospheres,
	value,
	onChangeFn,
	error,
}: {
	readonly atmospheres: readonly AtmosphereSchema.Type[];
	readonly value: string;
	readonly onChangeFn: (uid: string) => void;
	readonly error?: string;
}) => (
	<StudioSearchCombobox
		label="Atmosphere"
		required
		placeholder="Search atmospheres..."
		emptyLabel="No matching atmospheres"
		emptyIcon={CloudSun}
		emptyDescription="Create an Atmosphere in Game → Atmospheres, then return here to choose it."
		displaySelectedLabel
		value={value}
		error={error}
		onChangeFn={onChangeFn}
		options={atmospheres.map(({ uid, title }) => ({
			id: uid,
			label: title,
			terms: [
				uid,
				title,
			],
		}))}
		renderPreviewFn={() => <CloudSun className="size-5 text-accent" />}
	/>
);
