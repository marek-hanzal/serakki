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
	const [branch, setBranchFn] = useState<"dragged" | "receiver">("dragged");
	const references = interaction[branch];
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
				label="Lines"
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
			{match(references)
				.with(undefined, () => <Markdown>No Lines configured.</Markdown>)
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
