import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { InteractionParticipant } from "~studio/item-apply-receive/type/InteractionParticipant";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { ButtonLink } from "~studio/studio-control/ui/ButtonLink";
import { Fact } from "~studio/studio-control/ui/Fact";
import { FactList } from "~studio/studio-control/ui/FactList";
import { SelectorDetail } from "./SelectorDetail";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";
import { Markdown } from "~/primitive/ui/Markdown";
import { OutcomeDetail } from "./OutcomeDetail";
import { readInteractionSubjectsFn } from "~studio/item-definition/fn/readInteractionSubjectsFn";

export const InteractionDetail = ({
	direction,
	index,
	position,
	item,
	interaction,
	revealed,
}: {
	readonly direction: InteractionSchema.Type["on"];
	readonly index: number;
	readonly position: number;
	readonly item: ItemSchema.Type;
	readonly interaction: InteractionSchema.Type;
	/** An Edit return revealed this interaction. */
	readonly revealed: boolean;
}) => {
	const project = useStudioProject();
	const [branch, setBranchFn] = useState<InteractionParticipant>("dragged");
	const action = interaction[branch];
	const subjects = readInteractionSubjectsFn({
		item,
		items: [
			...project.config.itemById.values(),
		],
		interaction,
		branch,
	});
	return (
		<StudioRootCard
			dataUi="StudioItemInteractionDetailCard"
			data-ui-entry-uid={interaction.uid}
			data-ui-revealed={revealed}
		>
			<ButtonLink
				data-action={`edit ${direction} rule`}
				to="/studio/$projectId/items/$itemUid/form/$sectionId"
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
			<FactList>
				<Fact
					label="Interaction"
					value={
						<SelectorDetail
							selector={interaction.selector}
							eyebrow={direction === "apply" ? "Apply to" : "Receive from"}
						/>
					}
				/>
			</FactList>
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
			{action === undefined ? (
				<Markdown>No action configured.</Markdown>
			) : (
				<OutcomeDetail
					item={item}
					outcome={action}
					selfItemUid={subjects.length === 1 ? subjects[0].uid : null}
				/>
			)}
		</StudioRootCard>
	);
};
