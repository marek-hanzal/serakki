import type { z } from "zod";
import type { AtmosphereSchema } from "~/atmosphere/schema/AtmosphereSchema";
import { StudioSearchCombobox } from "~studio/studio-control/ui/StudioSearchCombobox";
import { CloudSun } from "lucide-react";
import type { ReactNode } from "react";
import { match, P } from "ts-pattern";
import { formatGameTimeFn } from "~studio/game-time/fn/formatGameTimeFn";

/** Selects one reusable Atmosphere without copying its definition into the consumer. */
export const AtmosphereSelector = ({
	atmospheres,
	description,
	value,
	onChangeFn,
	error,
}: {
	readonly atmospheres: readonly z.infer<typeof AtmosphereSchema>[];
	readonly description?: ReactNode;
	readonly value: number;
	readonly onChangeFn: (uid: number) => void;
	readonly error?: string;
}) => (
	<StudioSearchCombobox
		onClearFn={() => onChangeFn(0)}
		label="Atmosphere"
		description={description}
		required
		placeholder="Search atmospheres..."
		emptyLabel="No matching atmospheres"
		emptyIcon={CloudSun}
		emptyDescription="Create an Atmosphere in Game → Atmospheres, then return here to choose it."
		displaySelectedLabel
		value={value}
		error={error}
		onChangeFn={onChangeFn}
		options={atmospheres.map(({ uid, title, lighting }) => ({
			id: uid,
			label: title,
			meta: match(lighting.phases)
				.with([], () => "No timeline phases")
				.with(
					[
						P._,
					],
					() => "All day",
				)
				.otherwise(
					(phases) =>
						`${phases.length} phases · ${phases
							.slice(0, 3)
							.map(({ timeOfDayMs }) => formatGameTimeFn(timeOfDayMs))
							.join(" · ")}${phases.length > 3 ? " · …" : ""}`,
				),
			terms: [
				uid,
				title,
			],
		}))}
		renderPreviewFn={() => <CloudSun className="size-5 text-accent" />}
	/>
);
