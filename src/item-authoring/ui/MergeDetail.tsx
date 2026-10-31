import { Markdown } from "~/ui/ui/Markdown";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { readSpaceDestinationLabelFn } from "~/space/fn/readSpaceDestinationLabelFn";
import { isMatching, match, P } from "ts-pattern";

import { ArrowUpRight } from "lucide-react";
import type { MergeSchema } from "~/item-merge/schema/MergeSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { DetailFact } from "~/item-authoring/ui/DetailFact";
import { DetailFacts } from "~/item-authoring/ui/DetailFacts";
import { OutcomeDetail } from "~/item-authoring/ui/OutcomeDetail";
import { SelectorDetail } from "~/item-authoring/ui/SelectorDetail";
import { DetailReference } from "~/item-authoring/ui/DetailReference";

import { SpaceDetailReference } from "~/space-authoring/ui/SpaceDetailReference";

export const MergeDetail = ({
	index,
	itemUid,
	merge,
}: {
	readonly index: number;
	readonly itemUid: string;
	readonly merge: MergeSchema.Type;
}) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const target = match(merge)
		.with(
			{
				action: "space",
				space: {
					type: "inventory",
				},
			},
			({ space }) => (
				<SpaceDetailReference spaceUid={space.spaceUid}>
					{readSpaceDestinationLabelFn(space, project.config.spaces)}
				</SpaceDetailReference>
			),
		)
		.with(
			{
				action: "space",
			},
			({ space }) => readSpaceDestinationLabelFn(space, project.config.spaces),
		)
		.otherwise(({ target }) => <SelectorDetail selector={target} />);
	return (
		<StudioRootCard dataUi="StudioItemMergeDetailCard">
			<h3 className="text-base font-semibold">
				<ButtonLink
					data-action="edit merge rule"
					from={studioEntry}
					to="./items/$itemUid/form/$sectionId"
					params={{
						projectId: project.projectId,
						itemUid,
						sectionId: "merges",
					}}
					search={{
						merge: index,
					}}
					className="group inline-flex min-h-0 w-fit max-w-full flex-none items-center justify-start gap-1.5 rounded-none border-0 bg-transparent p-0 text-left text-[inherit] font-[inherit] decoration-accent/55 underline-offset-4 shadow-none hover:border-transparent hover:bg-transparent hover:text-accent hover:underline active:bg-transparent"
					data-ui="StudioItemMergeDetailEditLink"
				>
					Merge {index + 1}
					<ArrowUpRight className="size-4 shrink-0 text-muted transition-colors group-hover:text-accent" />
				</ButtonLink>
			</h3>
			<DetailFacts>
				<DetailFact
					label="Target"
					description={
						<Markdown>
							{
								"The item you drop this item **onto**.\n\nDirection matters: A onto B is different from B onto A.\n"
							}
						</Markdown>
					}
					value={target}
				/>
				<DetailFact
					label="Dragged item"
					description={
						<Markdown>
							{
								"What happens to the Item you drag:\n\n- **Use:** keep it and place it near the target.\n- **Consume:** remove the Item.\n- **Spend:** use one of its Units.\n- **Space:** let this Item receive a dropped Item and send it to the chosen Space."
							}
						</Markdown>
					}
					value={match(merge.action)
						.with("space", () => "Space")
						.with("spend", () => "Spend")
						.with("use", () => "Use")
						.with("consume", () => "Consume")
						.exhaustive()}
				/>
				{isMatching(
					{
						result: P.any,
					},
					merge,
				) ? (
					<DetailFact
						label={merge.effect === "stack" ? "Active form" : "Replacement item"}
						value={<DetailReference itemUid={merge.result} />}
					/>
				) : null}
				<DetailFact
					label="Target item"
					description={
						<Markdown>
							{
								"What happens to the item receiving the drop:\n\n- **Keep:** leave it.\n- **Remove:** remove one item.\n- **Replace:** swap one item.\n- **Spend:** remove one Unit.\n- **Stack:** preserve the target asleep beneath a fresh form.\n- **Restore:** retire the target and return its predecessor, or remove it if none exists.\n"
							}
						</Markdown>
					}
					value={match(merge.effect)
						.with("spend", () => "Spend")
						.with("keep", () => "Keep")
						.with("remove", () => "Remove")
						.with("replace", () => "Replace")
						.with("stack", () => "Stack")
						.with("restore", () => "Restore")
						.exhaustive()}
				/>
			</DetailFacts>
			<OutcomeDetail
				emptyLabel="No extra outcome configured."
				outcome={merge.outcome}
				title="Extra outcome"
				description={
					<Markdown>
						{
							"Extra results this merge can create after it changes the dragged and target items.\n\nFor example, opening a chest can remove the chest and drop treasure. If there is no extra outcome, the changes to the two items are the whole result.\n"
						}
					</Markdown>
				}
			/>
		</StudioRootCard>
	);
};
