import type { z } from "zod";
import type { ReactNode } from "react";
import { match, P } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { readOutcomePresentationFn } from "~studio/outcome/fn/readOutcomePresentationFn";
import { readOutcomeTitleFn } from "~studio/outcome/fn/readOutcomeTitleFn";
import { OutcomeOption } from "~studio/outcome/ui/OutcomeOption";
import { useStudioItemOptionLabel } from "~studio/authoring-form/ui/useStudioItemOptionLabel";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { ConditionReferenceDetail } from "~studio/item-authoring/ui/ConditionReferenceDetail";
import { ArrowUpRight } from "lucide-react";
import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";
import { SpaceDetailReference } from "~studio/space-authoring/ui/SpaceDetailReference";

/** The row opens the one Item or Space the Outcome names; other Outcomes stay plain rows. */
const OutcomeRowLink = ({
	outcome,
	children,
}: {
	readonly outcome: z.infer<typeof OutcomeSchema>;
	readonly children: ReactNode;
}) => {
	const project = useStudioProject();
	return match(outcome)
		.with(
			{
				type: "item",
				subject: "item",
			},
			{
				type: "replace",
			},
			({ itemUid }) =>
				project.config.itemById.has(itemUid) ? (
					<LinkButtonLink
						data-action={`open item ${itemUid} identity`}
						to="/studio/$projectId/items/$itemUid/detail/$sectionId"
						params={{
							itemUid,
							projectId: project.projectId,
							sectionId: "identity",
						}}
						className="group inline-flex min-w-0 items-center gap-1 font-[inherit]"
					>
						{children}
						<ArrowUpRight className="size-3.5 shrink-0 text-muted transition-colors group-hover:text-accent" />
					</LinkButtonLink>
				) : (
					children
				),
		)
		.with(
			{
				type: "space",
				space: {
					spaceUid: P.select(),
				},
			},
			(spaceUid) => (
				<SpaceDetailReference spaceUid={spaceUid}>{children}</SpaceDetailReference>
			),
		)
		.with(
			{
				type: "space-reset",
			},
			({ spaceUid }) => (
				<SpaceDetailReference spaceUid={spaceUid}>{children}</SpaceDetailReference>
			),
		)
		.otherwise(() => children);
};

/** One read-only Outcome row with the Edit list's label, summary and reference chips. */
export const OutcomeRowDetail = ({
	item,
	index,
	outcome,
	selfItemUid,
}: {
	readonly item: ItemSchema.Type;
	readonly index: number;
	readonly outcome: z.infer<typeof OutcomeSchema>;
	readonly selfItemUid: number | null;
}) => {
	const project = useStudioProject();
	const readItemLabelFn = useStudioItemOptionLabel();
	const presentation = readOutcomePresentationFn({
		outcome,
		selfItemUid,
		ownerItem: item,
		items: project.config.itemById,
		conditions: item.conditions,
		spaces: project.config.spaces,
		playlists: project.config.music?.playlists,
		atmospheres: project.config.atmospheres,
		counters: project.config.counters,
		groups: project.config.groups,
		readItemLabelFn,
	});
	return (
		<div
			className="grid gap-1.5 border-l-2 border-accent pl-3"
			data-ui="StudioOutcomeDetailRow"
		>
			<OutcomeRowLink outcome={outcome}>
				<OutcomeOption
					label={readOutcomeTitleFn(index, presentation)}
					entries={[
						presentation,
					]}
					items={project.config.itemById}
					summary={presentation.summary}
				/>
			</OutcomeRowLink>
			<ConditionReferenceDetail
				conditionUid={outcome.available}
				item={item}
			/>
		</div>
	);
};
