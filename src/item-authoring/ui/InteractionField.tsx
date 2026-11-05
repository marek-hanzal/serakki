import { useLayoutEffect, useState } from "react";
import { useStore } from "@tanstack/react-form";
import { match } from "ts-pattern";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { useFormSession } from "./useFormSession";
import { useFormValidationIssues } from "./useFormValidationIssues";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { SelectorControl } from "~/production-authoring/ui/SelectorControl";
import { LineReferencesControl } from "~/production-authoring/ui/LineReferencesControl";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";
import { ConditionControl } from "~/condition/ui/ConditionControl";

/** Participant selection changes only presentation; removing its final Line disables that branch. */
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
	const removeParticipantFn = () => {
		const { [participant]: _, ...next } = interaction;
		onChangeFn(next);
	};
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
			</StudioFormCard>
			<StudioFormCard>
				<ConditionControl
					label="Available"
					optional
					value={interaction.available}
					error={readStudioFormValidationErrorFn(issues, "available")}
					description="Allow this entire interaction only when the selected Condition passes for its owning Item. A failed Condition rejects the selected interaction without trying another rule."
					onChangeFn={(available) =>
						onChangeFn({
							...interaction,
							available,
						})
					}
				/>
			</StudioFormCard>
			<StudioFormCard>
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
			</StudioFormCard>
			<LineReferencesControl
				key={participant}
				value={references ?? []}
				lines={lines ?? []}
				error={readStudioFormValidationErrorFn(issues, participant)}
				onRemoveEmptyFn={references?.length === 0 ? removeParticipantFn : undefined}
				onChangeFn={(value) => {
					if (value.length === 0) {
						removeParticipantFn();
						return;
					}
					onChangeFn({
						...interaction,
						[participant]: value,
					});
				}}
			/>
		</div>
	);
};
