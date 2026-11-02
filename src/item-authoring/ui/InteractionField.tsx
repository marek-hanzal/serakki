import { useLayoutEffect, useState } from "react";
import { useStore } from "@tanstack/react-form";
import { Trash2 } from "lucide-react";
import { match } from "ts-pattern";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { useFormSession } from "./useFormSession";
import { useFormValidationIssues } from "./useFormValidationIssues";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioIconButton } from "~/studio-control/ui/StudioIconButton";
import { SelectorControl } from "~/production-authoring/ui/SelectorControl";
import { LineReferencesControl } from "~/production-authoring/ui/LineReferencesControl";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";
import { Tooltip } from "~/ui/ui/Tooltip";

/** Participant selection changes only presentation; omitted and empty pools retain distinct meaning. */
export const InteractionField = ({
	direction,
	interaction,
	onChangeFn,
}: {
	readonly direction: ProductionDraft.Interaction["on"];
	readonly interaction: ProductionDraft.Interaction;
	readonly onChangeFn: (interaction: ProductionDraft.Interaction) => void;
}) => {
	const { form } = useFormSession();
	const lines = useStore(form.store, ({ values }) => values.lines);
	const { submissionAttempts } = useLineAuthoring();
	const [participant, setParticipantFn] = useState<"dragged" | "receiver">("dragged");
	const issues = useFormValidationIssues(interaction);
	const invalidParticipant = match(issues[0]?.path[0])
		.with("dragged", "receiver", (value) => value)
		.otherwise(() => undefined);
	useLayoutEffect(() => {
		if (invalidParticipant !== undefined) setParticipantFn(invalidParticipant);
	}, [
		invalidParticipant,
		submissionAttempts,
	]);
	const references = interaction[participant];
	const participantLabel = participant === "dragged" ? "Dragged Item" : "Target Item";
	return (
		<div
			className="grid gap-4"
			data-ui="InteractionField"
		>
			<StudioFormCard>
				<SelectorControl
					label={direction === "apply" ? "Apply to" : "Receive from"}
					value={interaction.selector}
					error={readStudioFormValidationErrorFn(issues, "selector")}
					onChangeFn={(selector) =>
						onChangeFn({
							...interaction,
							selector,
						})
					}
				/>
				<StudioChoiceControl
					label="Run first"
					value={interaction.first}
					options={[
						{
							value: "dragged",
							label: "Dragged Item",
						},
						{
							value: "target",
							label: "Target Item",
						},
					]}
					onChangeFn={(first) =>
						onChangeFn({
							...interaction,
							first,
						})
					}
				/>
			</StudioFormCard>
			<StudioFormCard>
				<div className="flex items-start gap-2">
					<div className="min-w-0 flex-1">
						<StudioChoiceControl
							label="Lines"
							value={participant}
							options={[
								{
									value: "dragged",
									label: "Dragged Item",
								},
								{
									value: "receiver",
									label: "Target Item",
								},
							]}
							onChangeFn={setParticipantFn}
						/>
					</div>
					{references === undefined ? null : (
						<Tooltip
							content={`Remove ${participantLabel} Lines configuration. Local Line definitions stay unchanged.`}
						>
							<StudioIconButton
								data-action={`remove ${participantLabel.toLowerCase()} lines configuration`}
								data-ui="InteractionLinesRemove"
								tabIndex={-1}
								onClick={() => {
									if (participant === "dragged") {
										const { dragged: _, ...next } = interaction;
										onChangeFn(next);
									} else {
										const { receiver: _, ...next } = interaction;
										onChangeFn(next);
									}
								}}
							>
								<Trash2 className="size-4" />
							</StudioIconButton>
						</Tooltip>
					)}
				</div>
				{references === undefined || references.length === 0 ? (
					<p className="text-sm text-muted">
						{references === undefined
							? "No Lines configured."
							: "Empty Lines pool. This interaction will reject."}
					</p>
				) : null}
			</StudioFormCard>
			<LineReferencesControl
				key={participant}
				value={references ?? []}
				lines={lines ?? []}
				error={readStudioFormValidationErrorFn(issues, participant)}
				onChangeFn={(value) =>
					onChangeFn({
						...interaction,
						[participant]: value,
					})
				}
			/>
		</div>
	);
};
