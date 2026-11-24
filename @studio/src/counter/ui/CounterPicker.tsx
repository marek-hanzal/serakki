import { Gauge } from "lucide-react";
import type { z } from "zod";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioSearchCombobox } from "~studio/studio-control/ui/StudioSearchCombobox";

/** Catalogue identity selection is independent of a participant's initial equipment. */
export const CounterPicker = ({
	value,
	field,
	error,
	onChangeFn,
}: {
	readonly value: number;
	/** The owning schema field; its description is the ⓘ text. */
	readonly field: z.core.$ZodType;
	readonly error?: string;
	readonly onChangeFn: (uid: number) => void;
}) => {
	const { config } = useStudioProject();
	return (
		<StudioSearchCombobox
			onClearFn={() => onChangeFn(0)}
			label="Counter"
			field={field}
			placeholder="Choose a Counter"
			emptyLabel="No matching Counters. Create one under Counters."
			value={value}
			error={error}
			options={config.counters.map(({ uid, title }) => ({
				id: uid,
				label: title,
				terms: [
					uid,
				],
			}))}
			renderPreviewFn={() => <Gauge className="size-5 text-accent" />}
			onChangeFn={onChangeFn}
		/>
	);
};
