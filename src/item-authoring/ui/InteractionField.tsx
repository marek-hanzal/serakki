import { useState } from "react";
import { useStore } from "@tanstack/react-form";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { useFormSession } from "./useFormSession";
import { useFormValidationIssues } from "./useFormValidationIssues";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { SelectorControl } from "~/production-authoring/ui/SelectorControl";
import { LineReferencesControl } from "~/production-authoring/ui/LineReferencesControl";
import { Button } from "~/ui/ui/Button";
import { Markdown } from "~/ui/ui/Markdown";

/** Branch tabs bind local definitions to two exact runtime subjects, never copy definitions onto a receiver. */
export const InteractionField = ({
	interaction,
	onChangeFn,
}: {
	readonly interaction: ProductionDraft.Interaction;
	readonly onChangeFn: (interaction: ProductionDraft.Interaction) => void;
}) => {
	const { form } = useFormSession();
	const lines = useStore(form.store, ({ values }) => values.lines);
	const [branch, setBranchFn] = useState<"dragged" | "receiver">("dragged");
	const issues = useFormValidationIssues(interaction);
	const references = interaction[branch];
	return (
		<div
			className="grid gap-4"
			data-ui="InteractionField"
		>
			<StudioFormCard>
				<StudioChoiceControl
					label="Interaction"
					value={interaction.on}
					options={[
						{
							value: "apply",
							label: "Apply",
						},
						{
							value: "receive",
							label: "Receive",
						},
					]}
					onChangeFn={(on) =>
						onChangeFn({
							...interaction,
							on,
						})
					}
				/>
				<SelectorControl
					label={interaction.on === "apply" ? "Apply to" : "Receive from"}
					value={interaction.selector}
					error={readStudioFormValidationErrorFn(issues, "selector")}
					onChangeFn={(selector) =>
						onChangeFn({
							...interaction,
							selector,
						})
					}
				/>
				<Markdown>
					The first matching Apply on the dragged Item wins before the first matching
					Receive on the target. Apply Any shadows every Receive. A selected rule owns the
					whole attempt: rejection never tries another rule or Swap.
				</Markdown>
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
				<StudioChoiceControl
					label="Branch"
					value={branch}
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
					onChangeFn={setBranchFn}
				/>
				<Markdown>
					{branch === "dragged"
						? "Self is the exact dragged Item. Conditions observe its original cell. Drop Self uses the captured target cell as its placement anchor."
						: "Self is the exact receiving Item. Conditions observe its original cell. Lines and Condition UIDs still belong to the Item authoring this interaction."}
				</Markdown>
				<Markdown>
					Both configured branches must succeed together. An absent branch is neutral. A
					configured branch with no ready Line rejects the complete interaction.
				</Markdown>
				<Button
					data-action={
						references === undefined
							? `configure ${branch} interaction branch`
							: `clear ${branch} interaction branch`
					}
					onClick={() => {
						if (references === undefined)
							onChangeFn({
								...interaction,
								[branch]: [],
							});
						else if (branch === "dragged") {
							const { dragged: _, ...next } = interaction;
							onChangeFn(next);
						} else {
							const { receiver: _, ...next } = interaction;
							onChangeFn(next);
						}
					}}
				>
					{references === undefined ? "Configure branch" : "Clear branch"}
				</Button>
			</StudioFormCard>
			{references === undefined ? null : (
				<LineReferencesControl
					key={branch}
					value={references}
					lines={lines ?? []}
					error={readStudioFormValidationErrorFn(issues, branch)}
					onChangeFn={(value) =>
						onChangeFn({
							...interaction,
							[branch]: value,
						})
					}
				/>
			)}
		</div>
	);
};
