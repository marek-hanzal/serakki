// long-file: 425 lines; one exhaustive Outcome match: each branch maps one Outcome type to its Studio presentation over the same lookup props.
import type { z } from "zod";
import { readSelectorLabelFn } from "~studio/item-definition/fn/readSelectorLabelFn";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { formatGameTimeFn } from "~studio/game-time/fn/formatGameTimeFn";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";

import { match, P } from "ts-pattern";

import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { MusicSchema } from "~/game-config/schema/MusicSchema";
import { readSpaceDestinationLabelFn } from "~studio/space/fn/readSpaceDestinationLabelFn";
import { readDropDestinationLabelFn } from "~studio/outcome/fn/readDropDestinationLabelFn";
import { readDropTargetLabelFn } from "~studio/outcome/fn/readDropTargetLabelFn";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";

const queryDistanceLabels = {
	any: "Anywhere in this Space",
	self: "Starting cell",
	close: "1 cell away",
	"near-close": "1–2 cells away",
	near: "2 cells away",
	far: "Any other cell",
} as const;

/** A draft delta is NaN until the author enters an amount; the sign selects the readable verb. */
const readCounterOperationFn = (delta: number): string => {
	if (!Number.isFinite(delta)) return "Choose an amount";
	if (delta > 0) return `Add ${delta}`;
	if (delta < 0) return `Subtract ${-delta}`;
	return "No change";
};

export namespace readOutcomePresentationFn {
	export interface Props {
		readonly outcome: z.infer<typeof OutcomeSchema>;
		readonly selfItemUid?: number | null;
		readonly ownerItem?: Pick<ItemSchema.Type, "uid" | "counters"> & {
			readonly production?: {
				readonly lines: readonly Pick<ProductionLineSchema.Type, "uid" | "title">[];
			};
		};
		readonly items?: GameConfig["itemById"];
		readonly groups: GameConfig["groups"];
		readonly conditions: readonly z.infer<typeof ConditionSchema>[];
		readonly spaces: readonly z.infer<typeof SpaceSchema>[] | undefined;
		readonly atmospheres?: GameConfig["atmospheres"];
		readonly playlists?: z.infer<typeof MusicSchema>["playlists"];
		readonly counters: GameConfig["counters"];
		readonly readItemLabelFn: (itemUid: number, fallback: string) => string;
	}
	export interface Output {
		readonly outcome: z.infer<typeof OutcomeSchema>;
		readonly label: string;
		readonly searchTerms: readonly (string | number)[];
		readonly summary: string;
	}
}

/** Owns the Studio-facing identity, search and compact summary for one authored outcome. */
export const readOutcomePresentationFn = ({
	outcome,
	ownerItem,
	selfItemUid = ownerItem?.uid,
	items,
	groups,
	conditions,
	spaces,
	playlists,
	atmospheres,
	counters,
	readItemLabelFn,
}: readOutcomePresentationFn.Props): readOutcomePresentationFn.Output => {
	const presentation = match(outcome)
		.with(
			{
				type: "order",
			},
			(value) => {
				const selectedItemUid = match(value.target)
					.with(
						{
							type: "self",
						},
						() => selfItemUid ?? undefined,
					)
					.with(
						{
							type: "query",
						},
						({ itemUid }) => itemUid,
					)
					.exhaustive();
				const item = match(selectedItemUid)
					.with(undefined, () => undefined)
					.otherwise((uid) => (uid === ownerItem?.uid ? ownerItem : items?.get(uid)));
				const production = item?.production?.lines.find(
					({ uid }) => uid === value.productionUid,
				);
				const target = match(value.target)
					.with(
						{
							type: "self",
						},
						() => "Self",
					)
					.with(
						{
							type: "query",
						},
						({ itemUid, distance }) =>
							`${readItemLabelFn(itemUid, "Choose an Item")} · ${queryDistanceLabels[distance]}`,
					)
					.exhaustive();
				return {
					label: `Order → ${production?.title || value.productionUid || "Choose a Production"}`,
					searchTerms: [
						"order",
						target,
						selectedItemUid ?? 0,
						value.productionUid,
						production?.title ?? "",
					],
					summary: `${target} · One request`,
				};
			},
		)
		.with(
			{
				type: "atmosphere",
			},
			({ atmosphereUid, durationMs }) => {
				const title =
					atmospheres?.find(({ uid }) => uid === atmosphereUid)?.title ?? atmosphereUid;
				const timing = match(durationMs)
					.with(0, () => "Instant")
					.otherwise((value) => (Number.isFinite(value) ? formatGameTimeFn(value) : "—"));
				return {
					label: `Atmosphere → ${title || "Choose an Atmosphere"} · ${timing}`,
					searchTerms: [
						"atmosphere",
						atmosphereUid,
						title,
					],
					summary: `Captured origin room · ${durationMs === 0 ? "Instant change" : "Left-to-right front"} · Saved selection`,
				};
			},
		)
		.with(
			{
				type: "time",
			},
			({ timeOfDayMs }) => ({
				label: `Time → ${Number.isFinite(timeOfDayMs) ? formatGameTimeFn(timeOfDayMs) : "—"}`,
				searchTerms: [
					"time",
					"clock",
					Number.isFinite(timeOfDayMs) ? formatGameTimeFn(timeOfDayMs) : "",
				],
				summary: "Set the world clock in every Space and Inventory",
			}),
		)
		.with(
			{
				type: "counter",
			},
			(value) => {
				const counter = counters.find(({ uid }) => uid === value.counterUid);

				const delta = Number.isFinite(value.delta)
					? `${value.delta > 0 ? "+" : ""}${value.delta}`
					: "—";
				const counterLabel = match({
					counter,
					counterUid: value.counterUid,
				})
					.with(
						{
							counter: P.not(undefined),
						},
						({ counter }) => counter.title || "Unnamed Counter",
					)
					.with(
						{
							counterUid: 0,
						},
						() => "Choose a Counter",
					)
					.otherwise(() => "Missing Counter");
				const label = `${counterLabel} ${delta}`;
				return {
					label,
					searchTerms: [
						value.counterUid,
						counter?.title ?? "",
						delta,
						"Self",
					],
					summary: `${readCounterOperationFn(value.delta)} · This exact Item · Clamped to its bounds`,
				};
			},
		)
		.with(
			{
				type: "counter-transfer",
			},
			({ counterUid }) => ({
				label: `Transfer ${counters.find(({ uid }) => uid === counterUid)?.title ?? (counterUid || "Choose a Counter")}`,
				searchTerms: [
					"transfer",
					counterUid,
					counters.find(({ uid }) => uid === counterUid)?.title ?? "",
				],
				summary: "Copy the Counter captured by this plan's Replace to its exact successor",
			}),
		)

		.with(
			{
				type: "replace",
			},
			({ itemUid }) => ({
				label: `Replace → ${readItemLabelFn(itemUid, "No item selected")}`,
				searchTerms: [
					"replace",
					itemUid,
					readItemLabelFn(itemUid, ""),
				],
				summary: "Fresh identity · Exact cell · Ordinary removal cleanup",
			}),
		)
		.with(
			{
				type: "remove",
			},
			() => ({
				label: "Remove",
				searchTerms: [
					"remove",
					"owner",
				],
				summary: "Remove this exact Item",
			}),
		)
		.with(
			{
				type: "playlist",
			},
			(value) => {
				const title = playlists?.[value.playlistUid]?.title;
				const label = match({
					title,
					playlistUid: value.playlistUid,
				})
					.with(
						{
							title: P.string,
						},
						({ title }) => title || "Unnamed Playlist",
					)
					.with(
						{
							playlistUid: 0,
						},
						() => "Choose a Playlist",
					)
					.otherwise(() => "Missing Playlist");
				return {
					label,
					searchTerms: [
						"playlist",
						"music",
						value.playlistUid,
						title ?? "",
					],
					summary: "Background music for the whole Game · Persists in the save",
				};
			},
		)
		.with(
			{
				type: "move",
			},
			(value) => {
				const target =
					value.target === undefined
						? "Wander"
						: readSelectorLabelFn({
								selector: value.target,
								groups,
								items: items ?? new Map(),
							});
				return {
					label: "Move",
					searchTerms: [
						"move",
						target,
					],
					summary: `${target} · One neighboring step/contact`,
				};
			},
		)

		.with(
			{
				type: "item",
				subject: "self",
			},
			(value) => ({
				label: "Drop Self",
				searchTerms: [
					"self",
					value.placement,
				],
				summary: `Preserve exact identity · ${value.placement}${value.destination === undefined ? "" : ` · ${readDropDestinationLabelFn(value.destination, spaces)}`}`,
			}),
		)
		.with(
			{
				type: "item",
				subject: "item",
			},
			(value) => {
				const { min, max } = value.quantity;
				const quantity = min === max ? `×${min}` : `×${min}–${max}`;
				const placement = value.placement === "drop" ? "Local drop" : "Random";
				return {
					label: readItemLabelFn(value.itemUid, "No item selected"),
					searchTerms: [
						value.itemUid,
						readItemLabelFn(value.itemUid, ""),
					],
					summary: `${quantity} · ${placement}${value.destination === undefined ? "" : ` · ${readDropDestinationLabelFn(value.destination, spaces)}`}${
						value.target === undefined
							? ""
							: ` · Target: ${readDropTargetLabelFn({
									target: value.target,
									spaces,
								})}`
					}`,
				};
			},
		)
		.with(
			{
				type: "space",
			},
			(value) => {
				const label = readSpaceDestinationLabelFn(value.space, spaces);
				return {
					label,
					searchTerms: [
						label,
						...match(value.space)
							.with("previous", () => [])
							.otherwise(({ spaceUid }) => [
								spaceUid,
							]),
					],
					summary: match(value.space)
						.with(
							"previous",
							() => "Return to the last Space left · Nothing without history",
						)
						.with(
							{
								type: "space",
							},
							() => "Travel to the shared Space",
						)
						.with(
							{
								type: "inventory",
							},
							() =>
								"Open this Item's Inventory · The Space initializes its first opening",
						)
						.exhaustive(),
				};
			},
		)
		.with(
			{
				type: "space-reset",
			},
			(value) => {
				const title = spaces?.find(({ uid }) => uid === value.spaceUid)?.title;
				const label = title ?? "No space selected";
				const target =
					value.targetSpaceUid === undefined
						? ""
						: ` · ${spaces?.find(({ uid }) => uid === value.targetSpaceUid)?.title ?? value.targetSpaceUid}`;
				return {
					label: `${label}${target}`,
					searchTerms: [
						value.spaceUid,
						`Space ${title ?? value.spaceUid}`,
						...(value.targetSpaceUid === undefined
							? []
							: [
									`Space ${value.targetSpaceUid}`,
								]),
					],
					summary: `Reset Space${target}`,
				};
			},
		)
		.exhaustive();
	return {
		outcome,
		...presentation,

		searchTerms: [
			...presentation.searchTerms,
			...(outcome.available === undefined
				? []
				: [
						outcome.available,
						conditions.find(({ uid }) => uid === outcome.available)?.title ?? "",
					]),
		],
	};
};
