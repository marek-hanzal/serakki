import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { Markdown } from "~/ui/ui/Markdown";
import type { ReactNode } from "react";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { projectAuthoredOutcomeFn } from "~/outcome/fn/projectAuthoredOutcomeFn";
import { Outcomes } from "~/outcome/ui/Outcomes";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { DetailReference } from "~/item-authoring/ui/DetailReference";
import { match, P } from "ts-pattern";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { OutcomeConditionFields } from "~/outcome/constant/OutcomeConditionFields";
import type { OutcomeConditionsSchema } from "~/outcome/schema/OutcomeConditionsSchema";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";
import { ButtonLink } from "~/ui/ui/ButtonLink";

import { StudioInfoTooltip } from "~/studio-control/ui/StudioInfoTooltip";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";

import { SpaceDetailReference } from "~/space-authoring/ui/SpaceDetailReference";

const OutcomeConditionsDetail = ({
	value,
	item,
}: {
	readonly value: Partial<OutcomeConditionsSchema.Type>;
	readonly item: ItemSchema.Type;
}) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	return match(value)
		.with(
			{
				enable: P.string,
				disable: P.string,
			},
			(conditions) => (
				<div data-ui="StudioOutcomeConditionsDetail">
					<FactList>
						{OutcomeConditionFields.map((field) => {
							const conditionUid = conditions[field];
							const condition = item.conditions.find(
								({ uid }) => uid === conditionUid,
							);
							return (
								<Fact
									key={field}
									label={field === "enable" ? "Enable" : "Disable"}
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
							);
						})}
					</FactList>
				</div>
			),
		)
		.otherwise(() => null);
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
	readonly selfItemUid?: string | null;
	readonly emptyLabel?: string;
	readonly outcome?: OutcomeTableSchema.Type;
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
			{readOutcomeSetsFn(outcome).length === 1 ? (
				<div className="mb-3 border-t border-line" />
			) : null}
			<Outcomes
				emptyLabel={emptyLabel ?? "No outcome configured."}
				outcome={projectAuthoredOutcomeFn(
					outcome,
					items,
					project.config.spaces,
					project.config.music?.playlists,
					selfItemUid ?? undefined,
					project.config.atmospheres,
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
								enable: P.string,
								disable: P.string,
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
				variant="studio-tree"
			/>
		</section>
	);
};
