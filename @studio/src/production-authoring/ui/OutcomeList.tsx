import { useLineAuthoring } from "~studio/production-authoring/ui/useLineAuthoring";
import { useLineAuthoringItems } from "~studio/production-authoring/ui/useLineAuthoringItems";
import { Markdown } from "~studio/ui/ui/Markdown";
import { match } from "ts-pattern";
import { useContext } from "react";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { editStudioCollectionFn } from "~studio/studio-control/fn/editStudioCollectionFn";

import {
	CloudSun,
	ListOrdered,
	Footprints,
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
import { useStudioItemOptionLabel } from "~studio/authoring-form/ui/useStudioItemOptionLabel";
import { StudioItemSearchThumbnail } from "~studio/authoring-form/ui/StudioItemSearchThumbnail";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { readRequiredStudioCollectionErrorFn } from "~studio/studio-control/fn/readRequiredStudioCollectionErrorFn";
import { StudioCollectionSelector } from "~studio/studio-control/ui/StudioCollectionSelector";
import { StudioFormSectionDivider } from "~studio/studio-control/ui/StudioFormSectionDivider";
import { useFormValidationFocus } from "~studio/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~studio/item-authoring/ui/useFormValidationIssues";
import { DraftDefaults } from "~studio/production-authoring/ui/DraftDefaults";
import { readOutcomePresentationFn } from "~studio/production-authoring/fn/readOutcomePresentationFn";
import { OutcomeFields } from "~studio/production-authoring/ui/OutcomeFields";
import { OutcomeOption } from "~studio/production-authoring/ui/OutcomeOption";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";

import type { ActionMenuOption } from "~studio/ui/type/ActionMenuOption";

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
} satisfies Record<OutcomeSchema.Type["type"], string>;

const readOutcomeAddOptionsFn = (
	catalog: Pick<GameConfig, "spaces" | "atmospheres">,
	onSelectFn: (outcome: OutcomeSchema.Type) => void,
	allowSelf: boolean,
	allowMove: boolean,
): readonly ActionMenuOption[] => {
	const inventorySpaceUid = catalog.spaces[0]?.uid;
	return [
		{
			id: "drop-local",
			label: "Drop - Local",
			description: "Place items in nearby empty cells beside the producer.",
			icon: <MapPin className="size-5" />,
			onSelectFn: () =>
				onSelectFn({
					...structuredClone(DraftDefaults.itemOutcome),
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
					placement: "random",
				}),
		},
		{
			id: "counter",
			label: "Counter",
			description:
				"Add to or subtract from a Counter on the participant running this action.",
			icon: <Gauge className="size-5" />,
			onSelectFn: () =>
				onSelectFn({
					type: "counter",
					counterUid: 0,
					delta: Number.NaN,
				}),
		},
		{
			id: "counter-transfer",
			label: "Transfer Counter",
			description:
				"After Replace, copy one Counter's current value and bounds from retired Self to the exact successor.",
			icon: <Gauge className="size-5" />,
			onSelectFn: () =>
				onSelectFn({
					type: "counter-transfer",
					counterUid: 0,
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
					itemUid: 0,
				}),
		},
		{
			id: "order",
			label: "Order",
			description:
				"Start one selected Production on the nearest matching Item that is ready.",
			icon: <ListOrdered className="size-5" />,
			onSelectFn: () =>
				onSelectFn({
					type: "order",
					target: {
						type: "query",
						itemUid: 0,
						distance: "any",
					},
					productionUid: 0,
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
						spaceUid: inventorySpaceUid ?? 0,
					},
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
						spaceUid: inventorySpaceUid ?? 0,
					},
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
					spaceUid: 0,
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
					atmosphereUid: catalog.atmospheres[0]?.uid ?? 0,
					duration: 1,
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
					playlistUid: 0,
				}),
		},
	].filter(
		({ id }) =>
			(allowMove || id !== "move") &&
			(allowSelf ||
				![
					"counter",
					"counter-transfer",
					"replace",
					"remove",
					"move",
					"space-inventory",
				].includes(id)),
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
	const onEditFn = (edit: editStudioCollectionFn.Edit<OutcomeSchema.Type>) =>
		onChangeFn(editStudioCollectionFn(value, edit));
	const catalog = {
		atmospheres: project.config.atmospheres,
		counters: project.config.counters,
		groups: project.config.groups,
		spaces: project.config.spaces,
		conditions,
	};
	const appendOutcomeFn = (outcome: OutcomeSchema.Type) =>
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
