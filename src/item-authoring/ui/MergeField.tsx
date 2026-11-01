import { useState } from "react";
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
import { Button } from "~/ui/ui/Button";
import { Markdown } from "~/ui/ui/Markdown";

/** Branch tabs bind local definitions to two exact runtime subjects, never copy definitions onto a receiver. */
export const MergeField = ({
	merge,
	onChangeFn,
}: {
	readonly merge: ProductionDraft.Merge;
	readonly onChangeFn: (merge: ProductionDraft.Merge) => void;
}) => {
	const { form } = useFormSession();
	const lines = useStore(form.store, ({ values }) => values.lines);
	const [branch, setBranchFn] = useState<"dragged" | "receiver">("dragged");
	const issues = useFormValidationIssues(merge);
	const references = merge[branch];
	return (
		<div
			className="grid gap-4"
			data-ui="MergeField"
		>
			<StudioFormCard>
				<StudioChoiceControl
					label="Interaction owner"
					value={merge.on}
					options={[
						{
							value: "dragged",
							label: "When dragged",
						},
						{
							value: "received",
							label: "When receiving",
						},
					]}
					onChangeFn={(on) => {
						const base = {
							uid: merge.uid,
							first: merge.first,
							dragged: merge.dragged,
							receiver: merge.receiver,
						};
						onChangeFn(
							match(on)
								.returnType<ProductionDraft.Merge>()
								.with("dragged", (on) => ({
									...base,
									on,
									target: {
										type: "item",
										itemUid: "",
									},
								}))
								.with("received", (on) => ({
									...base,
									on,
								}))
								.exhaustive(),
						);
					}}
				/>
				{match(merge)
					.with(
						{
							on: "dragged",
						},
						(dragged) => (
							<SelectorControl
								label="Merge with"
								value={dragged.target}
								error={readStudioFormValidationErrorFn(issues, "target")}
								onChangeFn={(target) =>
									onChangeFn({
										...dragged,
										target,
									})
								}
							/>
						),
					)
					.with(
						{
							on: "received",
						},
						() => (
							<Markdown>
								Receives an incoming Item only when its source has no matching
								directional Merge. Rejection never falls through to Swap.
							</Markdown>
						),
					)
					.exhaustive()}
				<StudioChoiceControl
					label="Run first"
					value={merge.first}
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
							...merge,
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
						: "Self is the exact receiving Item. Conditions observe its original cell. Lines and Condition UIDs still belong to the Item authoring this Merge."}
				</Markdown>
				<Markdown>
					Both configured branches must succeed together. An absent branch preserves its
					Item. A configured branch with no ready Line rejects the complete interaction.
				</Markdown>
				<Button
					data-action={
						references === undefined
							? `configure ${branch} merge branch`
							: `clear ${branch} merge branch`
					}
					onClick={() => {
						if (references === undefined)
							onChangeFn({
								...merge,
								[branch]: [],
							});
						else if (branch === "dragged") {
							const { dragged: _, ...next } = merge;
							onChangeFn(next);
						} else {
							const { receiver: _, ...next } = merge;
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
							...merge,
							[branch]: value,
						})
					}
				/>
			)}
		</div>
	);
};
