import { readOutcomeConditionsFn } from "~/outcome/fn/readOutcomeConditionsFn";
import type { StudioCollectionAddGroup } from "~/studio-control/type/StudioCollectionAddGroup";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { Markdown } from "~/ui/ui/Markdown";
import { match } from "ts-pattern";
import { useContext } from "react";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readConstantConditionUidFn } from "~/condition/fn/readConstantConditionUidFn";
import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";

import {
	CloudSun,
	ListFilter,
	ListOrdered,
	Footprints,
	LockKeyhole,
	Gauge,
	Layers,
	History,
	MapPin,
	ListMusic,
	Clock,
	Map as MapIcon,
	Shuffle,
	Sparkles,
	Trash2,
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
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";

import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";

const outcomeTypeLabels = {
	item: "Drop",
	counter: "Counter",
	remove: "Remove",
	replace: "Replace",
	order: "Order",
	move: "Move",
	lock: "Lock",
	space: "Space",
	"space-reset": "Reset Space",
	atmosphere: "Atmosphere",
	time: "Time",
	playlist: "Playlist",
} satisfies Record<OutcomeSchema.Type["type"], string>;

const readOutcomeAddOptionsFn = (
	catalog: Pick<GameConfig, "spaces" | "atmospheres"> & Pick<ItemSchema.Type, "conditions">,
	onSelectFn: (outcome: OutcomeSchema.Type) => void,
	allowSelf: boolean,
	conditional: boolean,
): readonly ActionMenuOption[] => {
	const inventorySpaceUid = catalog.spaces[0]?.uid;
	const conditions = conditional
		? {
				enable: readConstantConditionUidFn(true, catalog) ?? "",
				disable: readConstantConditionUidFn(false, catalog) ?? "",
			}
		: undefined;
	return [
		{
			id: "drop-local",
			label: "Drop - Local",
			description: "Place items in nearby empty cells beside the producer.",
			icon: <MapPin className="size-5" />,
			onSelectFn: () =>
				onSelectFn({
					...structuredClone(DraftDefaults.itemOutcome),
					...conditions,
				}),
		},
		{
			id: "drop-random",
			label: "Drop - Random",
			description: "Place items near random cells on the current Board.",
			icon: <Shuffle className="size-5" />,
			onSelectFn: () =>
				onSelectFn({
					...structuredClone(DraftDefaults.itemOutcome),
					...conditions,
					placement: "random",
				}),
		},
		{
			id: "counter",
			label: "Counter",
			description:
				"Add to or subtract from a Counter on this Item or selected matching Items.",
			icon: <Gauge className="size-5" />,
			onSelectFn: () =>
				onSelectFn({
					type: "counter",
					target: allowSelf
						? {
								type: "self",
							}
						: {
								type: "query",
								query: {
									selector: {
										type: "item",
										itemUid: "",
									},
									distance: "any",
								},
							},
					counterUid: "",
					operation: "add",
					amount: Number.NaN,
					...conditions,
				}),
		},
		{
			id: "remove",
			label: "Remove",
			description: "Remove the exact Item that runs this outcome.",
			icon: <Trash2 className="size-5" />,
			onSelectFn: () =>
				onSelectFn({
					type: "remove",
					...conditions,
				}),
		},
		{
			id: "replace",
			label: "Replace",
			description:
				"Remove Self and create a fresh Item in its exact cell. Work and owned rooms use ordinary removal cleanup.",
			icon: <Layers className="size-5" />,
			onSelectFn: () =>
				onSelectFn({
					type: "replace",
					itemUid: "",
					...conditions,
				}),
		},
		{
			id: "order",
			label: "Order",
			description:
				"Queue one selected Production on the nearest matching Item that accepts it.",
			icon: <ListOrdered className="size-5" />,
			onSelectFn: () =>
				onSelectFn({
					type: "order",
					target: {
						type: "query",
						query: {
							selector: {
								type: "item",
								itemUid: "",
							},
							distance: "any",
						},
					},
					productionUid: "",
					...conditions,
				}),
		},
		{
			id: "move",
			label: "Move",
			description: "Wander or approach a target by one neighboring step or contact.",
			icon: <Footprints className="size-5" />,
			onSelectFn: () =>
				onSelectFn({
					type: "move",
					...conditions,
				}),
		},
		{
			id: "lock",
			label: "Lock",
			description:
				"Keep this weighted pool’s selected Line until its unlock Condition passes.",
			icon: <LockKeyhole className="size-5" />,
			onSelectFn: () =>
				onSelectFn({
					type: "lock",
					unlock: readConstantConditionUidFn(false, catalog) ?? "",
					...conditions,
				}),
		},
		{
			id: "space",
			label: "Space",
			description: "Enter the shared global instance of a named Space.",
			icon: <MapIcon className="size-5" />,
			onSelectFn: () =>
				onSelectFn({
					type: "space",
					space: {
						type: "space",
						spaceUid: inventorySpaceUid ?? "",
					},
					...conditions,
				}),
		},
		{
			id: "space-previous",
			label: "Previous Space",
			description:
				"Return to the last space left. Without history, this outcome does nothing.",
			icon: <History className="size-5" />,
			onSelectFn: () =>
				onSelectFn({
					type: "space",
					space: "previous",
					...conditions,
				}),
		},
		{
			id: "space-inventory",
			label: "Inventory",
			description:
				"Open this Item's own storage area. The first time it is opened, the selected Space supplies its size and starting Items.",
			icon: <Sparkles className="size-5" />,
			onSelectFn: () =>
				onSelectFn({
					type: "space",
					space: {
						type: "inventory",
						spaceUid: inventorySpaceUid ?? "",
					},
					...conditions,
				}),
		},
		{
			id: "space-reset",
			label: "Reset Space",
			description:
				"Replace the Board where this action happens with a Space, or choose a different Space to replace.",
			icon: <MapIcon className="size-5" />,
			onSelectFn: () =>
				onSelectFn({
					type: "space-reset",
					spaceUid: "",
					...conditions,
				}),
		},
		{
			id: "atmosphere",
			label: "Atmosphere",
			description: "Select the Atmosphere for the captured origin room instance.",
			icon: <CloudSun className="size-5" />,
			onSelectFn: () =>
				onSelectFn({
					type: "atmosphere",
					atmosphereUid: catalog.atmospheres[0]?.uid ?? "",
					...conditions,
				}),
		},
		{
			id: "time",
			label: "Time",
			description:
				"Set the world clock to an exact time of day in every Space and Inventory.",
			icon: <Clock className="size-5" />,
			onSelectFn: () =>
				onSelectFn({
					type: "time",
					time: 720,
					...conditions,
				}),
		},
		{
			id: "playlist",
			label: "Playlist",
			description: "Change the game's background playlist with a smooth crossfade.",
			icon: <ListMusic className="size-5" />,
			onSelectFn: () =>
				onSelectFn({
					type: "playlist",
					...conditions,
				}),
		},
	].filter(
		({ id }) =>
			allowSelf ||
			![
				"replace",
				"remove",
				"move",
				"space-inventory",
			].includes(id),
	);
};

export const OutcomeList = ({
	inline = false,
	initialOutcomeIndex,
	onChangeFn,
	value,
}: {
	readonly inline?: boolean;
	readonly initialOutcomeIndex?: number;
	readonly onChangeFn: (outcomes: OutcomeSchema.Type[]) => void;
	readonly value: OutcomeSchema.Type[];
}) => {
	const panelWorkspace = useContext(StudioFormPanelsContext);
	const readItemLabelFn = useStudioItemOptionLabel();
	const project = useStudioProject();
	const {
		selfItem: ownerItem,
		definitions: { conditions },
	} = useLineAuthoring();
	const items = project.config.itemById;

	const validationIssues = useFormValidationIssues(value);
	const invalidOutcomeFocus = useFormValidationFocus(value);
	const presentations = value.map((outcome) =>
		readOutcomePresentationFn({
			selfItemUid: null,
			outcome,
			ownerItem,
			items,
			conditions: conditions,
			spaces: project.config.spaces,
			playlists: project.config.music?.playlists,
			atmospheres: project.config.atmospheres,
			readItemLabelFn,
		}),
	);
	const onEditFn = (edit: editStudioCollectionFn.Edit<OutcomeSchema.Type>) =>
		onChangeFn(editStudioCollectionFn(value, edit));
	const catalog = {
		atmospheres: project.config.atmospheres,
		spaces: project.config.spaces,
		conditions,
	};
	const appendOutcomeFn = (outcome: OutcomeSchema.Type) =>
		onEditFn({
			type: "append",
			value: outcome,
		});
	const addGroups: readonly StudioCollectionAddGroup[] = [
		{
			id: "outcome",
			label: "Outcome",
			description: "Run this result directly, with no outcome Conditions.",
			icon: <Sparkles className="size-5" />,
			options: readOutcomeAddOptionsFn(
				catalog,
				appendOutcomeFn,
				ownerItem !== undefined,
				false,
			),
		},
		{
			id: "conditional-outcome",
			label: "Conditional outcome",
			description: "Use Enable and Disable Conditions to control this result.",
			icon: <ListFilter className="size-5" />,
			options: readOutcomeAddOptionsFn(
				catalog,
				appendOutcomeFn,
				ownerItem !== undefined,
				true,
			).map((option) => ({
				...option,
				id: `conditional-${option.id}`,
			})),
		},
	];
	return (
		<section className="grid min-h-0 min-w-0 gap-3">
			{inline ? null : (
				<StudioFormSectionDivider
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
									`${readOutcomeConditionsFn(value[index]) === undefined ? "Outcome" : "Conditional outcome"} · ${outcomeTypeLabels[value[index].type]}`,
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
				itemLabelFn={(index) => {
					const { label } = presentations[index];
					return `Outcome ${index + 1} — ${label}`;
				}}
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
				addGroups={addGroups}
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
