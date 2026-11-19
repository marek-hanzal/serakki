import type { ReactNode } from "react";
import { match, P } from "ts-pattern";
import type { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { DetailReference } from "~studio/item-authoring/ui/DetailReference";
import { projectAuthoredOutcomeFn } from "~studio/outcome/fn/projectAuthoredOutcomeFn";
import type { OutcomeProjection } from "~studio/outcome/type/OutcomeProjection";
import { Outcomes } from "~studio/outcome/ui/Outcomes";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { ButtonLink } from "~studio/ui/ui/ButtonLink";
import { Fact } from "~studio/ui/ui/Fact";
import { FactList } from "~studio/ui/ui/FactList";
import { Markdown } from "~studio/ui/ui/Markdown";

import { StudioFormSectionDivider } from "~studio/studio-control/ui/StudioFormSectionDivider";
import { StudioInfoTooltip } from "~studio/studio-control/ui/StudioInfoTooltip";

import { SpaceDetailReference } from "~studio/space-authoring/ui/SpaceDetailReference";

const OutcomeConditionsDetail = ({
	value,
	item,
}: {
	readonly value: OutcomeProjection.Availability;
	readonly item: ItemSchema.Type;
}) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const conditionUid = value.available;
	if (conditionUid === undefined) return null;
	const condition = item.conditions.find(({ uid }) => uid === conditionUid);
	return (
		<div data-ui="StudioOutcomeConditionsDetail">
			<FactList>
				<Fact
					label="Available"
					value={
						condition === undefined ? (
							"Condition not found."
						) : (
							<ButtonLink
								data-action={`open condition ${conditionUid}`}
								from={studioEntry}
								to="./items/$itemUid/detail/$sectionId"
								params={{
									projectId: project.projectId,
									itemUid: item.uid,
									sectionId: "conditions",
								}}
								search={{
									conditionUid,
								}}
								className="min-h-0 w-fit justify-start border-0 bg-transparent p-0 text-left shadow-none hover:bg-transparent"
							>
								{condition.title}
							</ButtonLink>
						)
					}
				/>
			</FactList>
		</div>
	);
};

/** Renders canonical authored outcome through the shared outcome presentation. */
export const OutcomeDetail = ({
	item,
	emptyLabel,
	outcome,
	title,
	description,
	selfItemUid = item.uid,
}: {
	readonly item: ItemSchema.Type;
	readonly selfItemUid?: number | null;
	readonly emptyLabel?: string;
	readonly outcome: OutcomePlanSchema.Type | InteractionBranchSchema.Type | IntervalSchema.Type;
	readonly title?: ReactNode;
	readonly description?: ReactNode;
}) => {
	const project = useStudioProject();

	const items = project.config.itemById;
	return (
		<section
			className="min-w-0"
			data-ui="StudioOutcomeDetail"
		>
			<h4 className="flex items-center gap-1 pb-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted">
				{title ?? "Outcomes"}
				<StudioInfoTooltip
					content={
						description ?? (
							<Markdown>
								What this action can create or change. Amounts, chances and
								conditions determine the final result.
							</Markdown>
						)
					}
				/>
			</h4>
			{match(outcome)
				.with(
					{
						available: P.number,
					},
					(plan) => (
						<OutcomeConditionsDetail
							value={plan}
							item={item}
						/>
					),
				)
				.otherwise(() => null)}
			{readOutcomeSetsFn(outcome).length === 1 ? (
				<div className="mb-3 border-t border-line" />
			) : null}
			<Outcomes
				emptyLabel={emptyLabel ?? "No outcome configured."}
				outcome={projectAuthoredOutcomeFn(
					outcome,
					items,
					project.config.groups,
					project.config.spaces,
					project.config.music?.playlists,
					selfItemUid ?? undefined,
					project.config.atmospheres,
					project.config.counters,
				)}
				renderItemDetailFn={(outputItem) => (
					<div className="ml-24">
						<OutcomeConditionsDetail
							value={outputItem}
							item={item}
						/>
					</div>
				)}
				renderNonItemDetailFn={(outcome) => (
					<OutcomeConditionsDetail
						value={outcome}
						item={item}
					/>
				)}
				renderItemFn={(item, eyebrow) => (
					<DetailReference
						eyebrow={eyebrow}
						itemUid={item.itemUid}
						description={item.placement === "random" ? "Random" : "Drop"}
					/>
				)}
				renderSetDetailFn={(set) =>
					match(set)
						.with(
							{
								available: P.number,
							},
							(gated) => (
								<div className="mb-3 grid gap-3">
									<StudioFormSectionDivider
										title="Conditions"
										variant="secondary"
									/>
									<OutcomeConditionsDetail
										value={gated}
										item={item}
									/>
									<StudioFormSectionDivider
										title="Outcomes"
										variant="secondary"
									/>
								</div>
							),
						)
						.otherwise(() => null)
				}
				renderSpaceReferenceFn={(spaceUid, label) => (
					<SpaceDetailReference spaceUid={spaceUid}>{label}</SpaceDetailReference>
				)}
			/>
		</section>
	);
};
