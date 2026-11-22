import { GameClock } from "~/game-time/constant/GameClock";
import type { z } from "zod";
import {
	Clock,
	CloudSun,
	Footprints,
	Gauge,
	History,
	Layers,
	ListMusic,
	ListOrdered,
	Map as MapIcon,
	MapPin,
	Shuffle,
	Sparkles,
	Trash2,
} from "lucide-react";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { DraftDefaults } from "~studio/production-authoring/ui/DraftDefaults";
import type { StudioAddChoiceOption } from "~studio/studio-control/type/StudioAddChoiceOption";

/** Outcome kinds an author may add in this line context, each with its starting draft. */
export const readOutcomeAddOptionsFn = (
	catalog: Pick<GameConfig, "spaces" | "atmospheres">,
	onSelectFn: (outcome: z.infer<typeof OutcomeSchema>) => void,
	allowSelf: boolean,
	allowMove: boolean,
): readonly StudioAddChoiceOption[] => {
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
					durationMs: GameClock.MinuteMs,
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
					timeOfDayMs: 12 * GameClock.HourMs,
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
