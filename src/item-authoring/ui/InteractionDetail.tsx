import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { DetailFact } from "./DetailFact";
import { DetailFacts } from "./DetailFacts";
import { SelectorDetail } from "./SelectorDetail";
import { LineReferencesDetail } from "./LineReferencesDetail";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { Markdown } from "~/ui/ui/Markdown";

export const InteractionDetail = ({
	index,
	item,
	interaction,
}: {
	readonly index: number;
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
				data-action="edit interaction rule"
				from={studioEntry}
				to="./items/$itemUid/form/$sectionId"
				params={{
					projectId: project.projectId,
					itemUid: item.uid,
					sectionId: "interactions",
				}}
				search={{
					interaction: index,
				}}
			>
				{interaction.on === "apply" ? "Apply" : "Receive"} {index + 1}
				<ArrowUpRight className="size-4" />
			</ButtonLink>
			<DetailFacts>
				<DetailFact
					label="Interaction"
					value={
						<SelectorDetail
							selector={interaction.selector}
							eyebrow={interaction.on === "apply" ? "Apply to" : "Receive from"}
						/>
					}
				/>
				<DetailFact
					label="Run first"
					value={interaction.first === "dragged" ? "Dragged Item" : "Target Item"}
				/>
			</DetailFacts>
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
					? "Self is the exact dragged Item at its original Condition origin."
					: "Self is the exact receiving Item. Local Lines and Conditions belong to this interaction's author."}
			</Markdown>
			{references === undefined ? (
				<Markdown>Neutral success. This branch makes no change.</Markdown>
			) : (
				<LineReferencesDetail
					item={item}
					value={references}
					interactionUse={{
						sourceUid: interaction.uid,
						interactionBranch: branch === "dragged" ? "dragged" : "target",
					}}
				/>
			)}
		</StudioRootCard>
	);
};
