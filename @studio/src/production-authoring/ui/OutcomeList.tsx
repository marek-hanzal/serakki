import type { z } from "zod";
import { useLineAuthoring } from "~studio/production-authoring/ui/useLineAuthoring";
import { useLineAuthoringItems } from "~studio/production-authoring/ui/useLineAuthoringItems";
import { Markdown } from "~/primitive/ui/Markdown";
import { match } from "ts-pattern";
import { useContext } from "react";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { editStudioCollectionFn } from "~studio/studio-control/fn/editStudioCollectionFn";
import { Sparkles } from "lucide-react";
import { useStudioItemOptionLabel } from "~studio/authoring-form/ui/useStudioItemOptionLabel";
import { StudioItemSearchThumbnail } from "~studio/authoring-form/ui/StudioItemSearchThumbnail";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { readRequiredStudioCollectionErrorFn } from "~studio/studio-control/fn/readRequiredStudioCollectionErrorFn";
import { StudioCollectionSelector } from "~studio/studio-control/ui/StudioCollectionSelector";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { useFormValidationFocus } from "~studio/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~studio/item-authoring/ui/useFormValidationIssues";
import { readOutcomePresentationFn } from "~studio/outcome/fn/readOutcomePresentationFn";
import { readOutcomeTitleFn } from "~studio/outcome/fn/readOutcomeTitleFn";
import { OutcomeFields } from "~studio/production-authoring/ui/OutcomeFields";
import { OutcomeOption } from "~studio/outcome/ui/OutcomeOption";
import { readOutcomeAddOptionsFn } from "~studio/production-authoring/ui/readOutcomeAddOptionsFn";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";

const outcomeTypeLabels = {
	item: "Drop",
	counter: "Counter",
	"counter-transfer": "Transfer Counter",
	remove: "Remove",
	replace: "Replace",
	order: "Order",
	move: "Move",
	space: "Space",
	"space-reset": "Reset Space",
	atmosphere: "Atmosphere",
	time: "Time",
	playlist: "Playlist",
} satisfies Record<z.infer<typeof OutcomeSchema>["type"], string>;

export const OutcomeList = ({
	inline = false,
	initialOutcomeIndex,
	onChangeFn,
	value,
}: {
	readonly inline?: boolean;
	readonly initialOutcomeIndex?: number;
	readonly onChangeFn: (outcomes: z.infer<typeof OutcomeSchema>[]) => void;
	readonly value: z.infer<typeof OutcomeSchema>[];
}) => {
	const panelWorkspace = useContext(StudioFormPanelsContext);
	const readItemLabelFn = useStudioItemOptionLabel();
	const project = useStudioProject();
	const {
		selfItem: ownerItem,
		interaction,
		definitions: { conditions },
	} = useLineAuthoring();
	const items = project.config.itemById;
	const { selfSubjects } = useLineAuthoringItems();
	const selfItemUid = selfSubjects.length === 1 ? selfSubjects[0].uid : null;

	const validationIssues = useFormValidationIssues(value);
	const invalidOutcomeFocus = useFormValidationFocus(value);
	const presentations = value.map((outcome) =>
		readOutcomePresentationFn({
			selfItemUid,
			outcome,
			ownerItem,
			items,
			conditions: conditions,
			spaces: project.config.spaces,
			playlists: project.config.music?.playlists,
			atmospheres: project.config.atmospheres,
			counters: project.config.counters,
			groups: project.config.groups,
			readItemLabelFn,
		}),
	);
	const onEditFn = (edit: editStudioCollectionFn.Edit<z.infer<typeof OutcomeSchema>>) =>
		onChangeFn(editStudioCollectionFn(value, edit));
	const catalog = {
		atmospheres: project.config.atmospheres,
		counters: project.config.counters,
		groups: project.config.groups,
		spaces: project.config.spaces,
		conditions,
	};
	const appendOutcomeFn = (outcome: z.infer<typeof OutcomeSchema>) =>
		onEditFn({
			type: "append",
			value: outcome,
		});
	const addOptions = readOutcomeAddOptionsFn(
		catalog,
		appendOutcomeFn,
		ownerItem !== undefined,
		interaction === undefined,
	);
	return (
		<section className="grid min-h-0 min-w-0 gap-3">
			{inline ? null : (
				<FormSectionDivider
					description={
						<Markdown>
							Outcomes apply in order. Each result can have its own conditions.
						</Markdown>
					}
					title="Outcomes"
					variant="secondary"
				/>
			)}
			<StudioCollectionSelector
				dataUi="StudioOutcomesCollection"
				panel={
					panelWorkspace === undefined
						? undefined
						: {
								title: "Outcomes",
								...(inline
									? {
											inline: true as const,
										}
									: {
											openLabel: "View outcomes",
											openAction: "open outcomes",
										}),
								entryTitle: "Outcome",
								entryTitleFn: (index) =>
									`Outcome · ${outcomeTypeLabels[value[index].type]}`,
								createLabel: "Create outcome",
								initialOpen: initialOutcomeIndex !== undefined,
								icon: Sparkles,
							}
				}
				count={value.length}
				error={readRequiredStudioCollectionErrorFn(
					validationIssues,
					value.length,
					1,
					"Add at least one outcome.",
				)}
				initialSelectedIndex={initialOutcomeIndex}
				itemLabelFn={(index) => readOutcomeTitleFn(index, presentations[index])}
				itemSearchTermsFn={(index) => presentations[index].searchTerms}
				label="Outcomes"
				itemMetaFn={(index) => presentations[index].summary}
				renderItemContentFn={(index, label) => (
					<OutcomeOption
						label={label}
						entries={[
							presentations[index],
						]}
						items={items}
						summary={presentations[index].summary}
					/>
				)}
				renderSelectedItemPreviewFn={(index) => (
					<StudioItemSearchThumbnail
						item={
							index === undefined
								? undefined
								: match(value[index])
										.with(
											{
												type: "replace",
											},
											{
												type: "item",
												subject: "item",
											},
											({ itemUid }) => items.get(itemUid),
										)
										.otherwise(() => undefined)
						}
						selected
					/>
				)}
				addOptions={addOptions}
				addChoiceTitle="Add an Outcome"
				onDuplicateFn={(index) =>
					onEditFn({
						type: "duplicate",
						index,
						copyFn: structuredClone,
					})
				}
				onMoveFn={(from, to) =>
					onEditFn({
						type: "move",
						from,
						to,
					})
				}
				onRemoveFn={(index) =>
					onEditFn({
						type: "remove",
						index,
					})
				}
				focusRequest={invalidOutcomeFocus}
			>
				{(index) => (
					<OutcomeFields
						value={value[index]}
						onChangeFn={(next) =>
							onEditFn({
								type: "replace",
								index,
								value: next,
							})
						}
					/>
				)}
			</StudioCollectionSelector>
		</section>
	);
};
