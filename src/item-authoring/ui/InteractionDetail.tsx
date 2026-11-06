import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { match } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { DetailFact } from "./DetailFact";
import { DetailFacts } from "./DetailFacts";
import { SelectorDetail } from "./SelectorDetail";
import { WeightedLinesDetail } from "./WeightedLinesDetail";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { Markdown } from "~/ui/ui/Markdown";
import { OutcomeDetail } from "./OutcomeDetail";
import { readInteractionSubjectsFn } from "~/item-definition/fn/readInteractionSubjectsFn";

export const InteractionDetail = ({
	direction,
	index,
	position,
	item,
	interaction,
}: {
	readonly direction: InteractionSchema.Type["on"];
	readonly index: number;
	readonly position: number;
	readonly item: ItemSchema.Type;
	readonly interaction: InteractionSchema.Type;
}) => {
	const studioEntry = useStudioEntry();
	const project = useStudioProject();
	const [branch, setBranchFn] = useState<InteractionSchema.Participant>("dragged");
	const action = interaction[branch];
	return (
		<StudioRootCard dataUi="StudioItemInteractionDetailCard">
			<ButtonLink
				data-action={`edit ${direction} rule`}
				from={studioEntry}
				to="./items/$itemUid/form/$sectionId"
				params={{
					projectId: project.projectId,
					itemUid: item.uid,
					sectionId: direction,
				}}
				search={{
					interaction: index,
				}}
			>
				{direction === "apply" ? "Apply" : "Receive"} {position + 1}
				<ArrowUpRight className="size-4" />
			</ButtonLink>
			<DetailFacts>
				<DetailFact
					label="Interaction"
					value={
						<SelectorDetail
							selector={interaction.selector}
							eyebrow={direction === "apply" ? "Apply to" : "Receive from"}
						/>
					}
				/>
				<DetailFact
					label="Available"
					value={
						interaction.available === undefined
							? "Always"
							: (item.conditions.find(({ uid }) => uid === interaction.available)
									?.title ?? "Condition not found.")
					}
				/>
			</DetailFacts>
			<StudioChoiceControl
				label="Participant"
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
			{match(action)
				.with(undefined, () => <Markdown>No action configured.</Markdown>)
				.with(
					{
						type: "sequence",
					},
					(outcome) => {
						const subjects = readInteractionSubjectsFn({
							item,
							items: [
								...project.config.itemById.values(),
							],
							interaction,
							branch,
						});
						return (
							<OutcomeDetail
								item={item}
								outcome={outcome}
								selfItemUid={subjects.length === 1 ? subjects[0].uid : null}
							/>
						);
					},
				)
				.with([], () => (
					<Markdown>Empty Lines pool. This interaction will reject.</Markdown>
				))
				.otherwise((references) => (
					<WeightedLinesDetail
						item={item}
						target={{
							sectionId: direction,
							interaction: index,
						}}
						value={references}
						interactionUse={{
							sourceUid: interaction.uid,
							interactionBranch: branch === "dragged" ? "dragged" : "target",
						}}
					/>
				))}
		</StudioRootCard>
	);
};
