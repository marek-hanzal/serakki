import type { z } from "zod";
import { Map as MapIcon, MapPin } from "lucide-react";
import type { ReactNode } from "react";
import type { SpaceResetOutcomeSchema } from "~/outcome/schema/SpaceResetOutcomeSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useFormValidationIssues } from "~studio/item-authoring/ui/useFormValidationIssues";
import { SpaceSelector } from "~studio/space-authoring/ui/SpaceSelector";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioSearchCombobox } from "~studio/studio-control/ui/StudioSearchCombobox";
import { Markdown } from "~/primitive/ui/Markdown";

const OutcomeTargetSpaceControl = ({
	onChangeFn,
	value,
	description,
}: {
	readonly value: z.infer<typeof SpaceResetOutcomeSchema>;
	readonly onChangeFn: (value: z.infer<typeof SpaceResetOutcomeSchema>) => void;
	readonly description: ReactNode;
}) => {
	const project = useStudioProject();
	return (
		<StudioSearchCombobox
			label="Target Space"
			description={description}
			emptyLabel="No matching Spaces"
			value={value.targetSpaceUid ?? 0}
			options={[
				{
					id: 0,
					label: "Action origin",
					meta: "Reset the room where this action runs.",
					terms: [],
				},
				...project.config.spaces.map(({ uid, title }) => ({
					id: uid,
					label: title,
					meta: "Reset this Space’s global room.",
					terms: [
						uid,
						title,
					],
				})),
			]}
			renderPreviewFn={({ id }) =>
				id === 0 ? (
					<MapPin className="size-5 text-accent" />
				) : (
					<MapIcon className="size-5 text-accent" />
				)
			}
			onChangeFn={(uid) => {
				if (uid === 0) {
					const { targetSpaceUid: _, ...next } = value;
					onChangeFn(next);
				} else
					onChangeFn({
						...value,
						targetSpaceUid: uid,
					});
			}}
		/>
	);
};

export const SpaceResetOutcomeFields = ({
	onChangeFn,
	value,
}: {
	readonly value: z.infer<typeof SpaceResetOutcomeSchema>;
	readonly onChangeFn: (value: z.infer<typeof SpaceResetOutcomeSchema>) => void;
}) => {
	const project = useStudioProject();
	const validationIssues = useFormValidationIssues(value);
	return (
		<div className="grid min-w-0 grid-cols-2 gap-x-[var(--ak-panel-padding)]">
			<SpaceSelector
				spaces={project.config.spaces ?? []}
				value={value.spaceUid}
				error={readStudioFormValidationErrorFn(validationIssues, "spaceUid")}
				onChangeFn={(spaceUid) =>
					onChangeFn({
						...value,
						spaceUid,
					})
				}
			/>
			<OutcomeTargetSpaceControl
				value={value}
				onChangeFn={onChangeFn}
				description={
					<Markdown>
						{
							"Leave empty to replace the Board where this action happens. Choose a named Space to replace its global instance instead."
						}
					</Markdown>
				}
			/>
		</div>
	);
};
