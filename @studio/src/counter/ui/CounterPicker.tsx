import { Gauge } from "lucide-react";
import type { ReactNode } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioSearchCombobox } from "~studio/studio-control/ui/StudioSearchCombobox";

/** Catalogue identity selection is independent of a participant's initial equipment. */
export const CounterPicker = ({
	value,
	description,
	error,
	onChangeFn,
}: {
	readonly value: number;
	readonly description: ReactNode;
	readonly error?: string;
	readonly onChangeFn: (uid: number) => void;
}) => {
	const { config } = useStudioProject();
	return (
		<StudioSearchCombobox
			onClearFn={() => onChangeFn(0)}
			label="Counter"
			description={description}
			placeholder="Choose a Counter"
			emptyLabel="No matching Counters. Create one under Counters."
			displaySelectedLabel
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
