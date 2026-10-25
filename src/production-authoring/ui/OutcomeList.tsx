import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";
import type { createTranslatorFn } from "~/translation/fn/createTranslatorFn";
import {
	DoorOpen,
	Footprints,
	History,
	MapPin,
	ListMusic,
	PanelsTopLeft,
	Shuffle,
	Sparkles,
} from "lucide-react";
import { useStudioItemOptionLabel } from "~/authoring-form/ui/useStudioItemOptionLabel";
import { StudioItemSearchThumbnail } from "~/authoring-form/ui/StudioItemSearchThumbnail";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { readRequiredStudioCollectionErrorFn } from "~/studio-control/fn/readRequiredStudioCollectionErrorFn";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { DraftDefaults } from "~/production-authoring/ui/DraftDefaults";
import { readOutcomePresentationFn } from "~/production-authoring/fn/readOutcomePresentationFn";
import { OutcomeFields } from "~/production-authoring/ui/OutcomeFields";
import { OutcomeOption } from "~/production-authoring/ui/OutcomeOption";
import { Mx } from "~/translation/ui/Mx";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";
import { useTranslator } from "~/translation/ui/useTranslator";

const readOutcomeAddOptionsFn = (
	translator: createTranslatorFn.Translator,
	inventoryTemplateUid: string | undefined,
	onSelectFn: (outcome: ProductionDraft.Outcome) => void,
): readonly ActionMenuOption[] => [
	{
		id: "move",
		label: translator.textFn("Move"),
		description: translator.textFn(
			"Move this item to a random nearby cell, merging with eligible occupants.",
		),
		icon: <Footprints className="size-5" />,
		onSelectFn: () =>
			onSelectFn({
				type: "move",
				distance: "near-close",
				rules: [],
			}),
	},
	{
		id: "drop-local",
		label: translator.textFn("Drop - Local"),
		description: translator.textFn("Place items in nearby empty cells beside the producer."),
		icon: <MapPin className="size-5" />,
		onSelectFn: () => onSelectFn(structuredClone(DraftDefaults.itemOutcome)),
	},
	{
		id: "drop-random",
		label: translator.textFn("Drop - Random"),
		description: translator.textFn("Place items near random cells on the current Board."),
		icon: <Shuffle className="size-5" />,
		onSelectFn: () =>
			onSelectFn({
				...structuredClone(DraftDefaults.itemOutcome),
				placement: "random",
			}),
	},
	{
		id: "space",
		label: translator.textFn("Space"),
		description: translator.textFn("Move to an exact space number."),
		icon: <DoorOpen className="size-5" />,
		onSelectFn: () =>
			onSelectFn({
				type: "space",
				space: 0,
				rules: [],
			}),
	},
	{
		id: "space-previous",
		label: translator.textFn("Previous Space"),
		description: translator.textFn(
			"Return to the last space left. Without history, this outcome does nothing.",
		),
		icon: <History className="size-5" />,
		onSelectFn: () =>
			onSelectFn({
				type: "space",
				space: "previous",
				rules: [],
			}),
	},
	{
		id: "space-inventory",
		label: translator.textFn("Inventory"),
		description: translator.textFn(
			"Open this item's Inventory, an item-owned Space initialized from a template on first use.",
		),
		icon: <Sparkles className="size-5" />,
		onSelectFn: () =>
			onSelectFn({
				type: "space",
				space: {
					type: "inventory",
					templateUid: inventoryTemplateUid ?? "",
				},
				rules: [],
			}),
	},
	{
		id: "template",
		label: translator.textFn("Template"),
		description: translator.textFn(
			"Replaces the outcome origin space with this template, or an explicit target space when configured.",
		),
		icon: <PanelsTopLeft className="size-5" />,
		onSelectFn: () =>
			onSelectFn({
				type: "template",
				templateUid: "",
				rules: [],
			}),
	},
	{
		id: "playlist",
		label: translator.textFn("Playlist"),
		description: translator.textFn(
			"Change the game's background playlist with a smooth crossfade.",
		),
		icon: <ListMusic className="size-5" />,
		onSelectFn: () =>
			onSelectFn({
				type: "playlist",
				rules: [],
			}),
	},
];

export const OutcomeList = ({
	initialRuleIndex,
	initialWhenIndex,
	initialOutcomeIndex,
	onChangeFn,
	value,
}: {
	readonly initialOutcomeIndex?: number;
	readonly onChangeFn: (outcomes: ProductionDraft.Outcome[]) => void;
	readonly initialRuleIndex?: number;
	readonly initialWhenIndex?: number;
	readonly value: ProductionDraft.Outcome[];
}) => {
	const readItemLabelFn = useStudioItemOptionLabel();
	const project = useStudioProject();
	const items = project.config.itemById ?? {};
	const translator = useTranslator();
	const validationIssues = useFormValidationIssues(value);
	const invalidOutcomeFocus = useFormValidationFocus(value);
	const presentations = value.map((outcome) =>
		readOutcomePresentationFn({
			outcome,
			templates: project.config.templates,
			playlists: project.config.music?.playlists,
			readItemLabelFn,
			translator,
		}),
	);
	const onEditFn = (edit: editStudioCollectionFn.Edit<ProductionDraft.Outcome>) =>
		onChangeFn(editStudioCollectionFn(value, edit));
	const addOptions = readOutcomeAddOptionsFn(
		translator,
		project.config.templates?.[0]?.uid,
		(outcome) =>
			onEditFn({
				type: "append",
				value: outcome,
			}),
	);
	return (
		<section className="grid gap-3">
			<StudioFormSectionDivider
				description={<Mx label="Outcomes help" />}
				title={translator.textFn("Outcomes")}
				variant="secondary"
			/>
			<StudioCollectionSelector
				dataUi="StudioOutcomesCollection"
				count={value.length}
				error={readRequiredStudioCollectionErrorFn(
					validationIssues,
					value.length,
					1,
					translator.textFn("Add at least one outcome."),
				)}
				initialSelectedIndex={initialOutcomeIndex}
				key={initialOutcomeIndex}
				itemLabelFn={(index) => {
					const { label } = presentations[index];
					return `${translator.textFn("Outcome")} ${index + 1} — ${label}`;
				}}
				itemSearchTermsFn={(index) => presentations[index].searchTerms}
				label={translator.textFn("Outcomes")}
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
							index === undefined || value[index]?.type !== "item"
								? undefined
								: items.get(value[index].itemUid)
						}
						selected
					/>
				)}
				addOptions={addOptions}
				onDuplicateFn={(index) =>
					onEditFn({
						type: "duplicate",
						index,
						copyFn: structuredClone,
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
						initialRuleIndex={
							index === initialOutcomeIndex ? initialRuleIndex : undefined
						}
						initialWhenIndex={
							index === initialOutcomeIndex ? initialWhenIndex : undefined
						}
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
