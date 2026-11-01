import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { match } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { MergeSchema } from "~/item-merge/schema/MergeSchema";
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

export const MergeDetail = ({
	index,
	item,
	merge,
}: {
	readonly index: number;
	readonly item: ItemSchema.Type;
	readonly merge: MergeSchema.Type;
}) => {
	const studioEntry = useStudioEntry();
	const project = useStudioProject();
	const [branch, setBranchFn] = useState<"dragged" | "receiver">("dragged");
	const references = merge[branch];
	return (
		<StudioRootCard dataUi="StudioItemMergeDetailCard">
			<ButtonLink
				data-action="edit merge rule"
				from={studioEntry}
				to="./items/$itemUid/form/$sectionId"
				params={{
					projectId: project.projectId,
					itemUid: item.uid,
					sectionId: "merges",
				}}
				search={{
					merge: index,
				}}
			>
				Merge {index + 1}
				<ArrowUpRight className="size-4" />
			</ButtonLink>
			<DetailFacts>
				<DetailFact
					label="Interaction"
					value={match(merge)
						.with(
							{
								on: "received",
							},
							() => "When receiving an Item",
						)
						.with(
							{
								on: "dragged",
							},
							({ target }) => <SelectorDetail selector={target} />,
						)
						.exhaustive()}
				/>
				<DetailFact
					label="Run first"
					value={merge.first === "dragged" ? "Dragged Item" : "Target Item"}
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
					: "Self is the exact receiving Item. Local Lines and Conditions belong to this Merge's author."}
			</Markdown>
			{references === undefined ? (
				<Markdown>Neutral success. This branch makes no change.</Markdown>
			) : (
				<LineReferencesDetail
					item={item}
					value={references}
					mergeUse={{
						sourceUid: merge.uid,
						mergeBranch: branch === "dragged" ? "dragged" : "target",
					}}
				/>
			)}
		</StudioRootCard>
	);
};
