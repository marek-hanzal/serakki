import { readOutcomeConditionsFn } from "~/outcome/fn/readOutcomeConditionsFn";
import { readSelectorLabelFn } from "~/item-definition/fn/readSelectorLabelFn";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { formatGameTimeFn } from "~/game-time/fn/formatGameTimeFn";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";

import { match, P } from "ts-pattern";

import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { MusicSchema } from "~/game-config/schema/MusicSchema";
import { readSpaceDestinationLabelFn } from "~/space/fn/readSpaceDestinationLabelFn";
import { readDropDestinationLabelFn } from "~/outcome/fn/readDropDestinationLabelFn";
import { readDropTargetLabelFn } from "~/outcome/fn/readDropTargetLabelFn";
import { OutcomeConditionFields } from "~/outcome/constant/OutcomeConditionFields";
import type { LineSchema } from "~/production-line/schema/LineSchema";

const counterSearchLabels = {
	any: "Anywhere in this Space",
	self: "Starting cell",
	close: "1 cell away",
	"near-close": "1–2 cells away",
	near: "2 cells away",
	far: "Any other cell",
} as const;

export namespace readOutcomePresentationFn {
	export interface Props {
		readonly outcome: OutcomeSchema.Type;
		readonly selfItemUid?: string | null;
		readonly ownerItem?: Pick<ItemSchema.Type, "uid" | "counters" | "production"> & {
			readonly lines?: readonly Pick<LineSchema.Type, "uid" | "title">[];
		};
		readonly items?: GameConfig["itemById"];
		readonly conditions: readonly ConditionSchema.Type[];
		readonly spaces: readonly SpaceSchema.Type[] | undefined;
		readonly atmospheres?: GameConfig["atmospheres"];
		readonly playlists?: MusicSchema.Type["playlists"];
		readonly readItemLabelFn: (itemUid: string, fallback: string) => string;
	}
	export interface Output {
		readonly outcome: OutcomeSchema.Type;
		readonly label: string;
		readonly searchTerms: readonly string[];
		readonly summary: string;
	}
}

/** Owns the Studio-facing identity, search and compact summary for one authored outcome. */
export const readOutcomePresentationFn = ({
	outcome,
	ownerItem,
	selfItemUid = ownerItem?.uid,
	items,
	conditions,
	spaces,
	playlists,
	atmospheres,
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
						({ query }) => query.selector.itemUid,
					)
					.exhaustive();
				const item = match(selectedItemUid)
					.with(undefined, () => undefined)
					.otherwise((uid) => (uid === ownerItem?.uid ? ownerItem : items?.get(uid)));
				const production = item?.production?.lines.find(
					({ uid }) => uid === value.productionUid,
				);
				const line = item?.lines?.find(({ uid }) => uid === production?.lineUid);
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
						({ query }) =>
							`${readItemLabelFn(query.selector.itemUid, "Choose an Item")} · ${counterSearchLabels[query.distance]}`,
					)
					.exhaustive();
				return {
					label: "Order",
					searchTerms: [
						"order",
						target,
						selectedItemUid ?? "",
						value.productionUid,
						line?.uid ?? "",
						line?.title ?? "",
					],
					summary: `${target} · ${line?.title || value.productionUid || "Choose a Production"} · One request`,
				};
			},
		)
		.with(
			{
				type: "atmosphere",
			},
			({ atmosphereUid }) => {
				const title =
					atmospheres?.find(({ uid }) => uid === atmosphereUid)?.title ?? atmosphereUid;
				return {
					label: `Atmosphere → ${title || "Choose an Atmosphere"}`,
					searchTerms: [
						"atmosphere",
						atmosphereUid,
						title,
					],
					summary: "Captured origin room · Smooth saved selection",
				};
			},
		)
		.with(
			{
				type: "time",
			},
			({ time }) => ({
				label: `Time → ${Number.isFinite(time) ? formatGameTimeFn(time) : "—"}`,
				searchTerms: [
					"time",
					"clock",
					Number.isFinite(time) ? formatGameTimeFn(time) : "",
				],
				summary: "Set the world clock in every Space and Inventory",
			}),
		)
		.with(
			{
				type: "counter",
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
						({ query }) => query.selector.itemUid,
					)
					.exhaustive();
				const selectedItem = match(selectedItemUid)
					.with(undefined, () => undefined)
					.otherwise((uid) => (uid === ownerItem?.uid ? ownerItem : items?.get(uid)));
				const counter = selectedItem?.counters?.find(({ uid }) => uid === value.counterUid);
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
						({ query }) =>
							`${readItemLabelFn(query.selector.itemUid, "Choose an Item")} · ${counterSearchLabels[query.distance]}`,
					)
					.exhaustive();
				const amount = Number.isFinite(value.amount) ? String(value.amount) : "—";
				const counterLabel = match({
					counter,
					selectedItem,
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
							counterUid: "",
						},
						() => "Choose a Counter",
					)
					.with(
						{
							selectedItem: undefined,
						},
						() => "Unresolved Counter",
					)
					.otherwise(() => "Missing Counter");
				const label = `${counterLabel} ${value.operation === "add" ? "+" : "−"}${amount}`;
				return {
					label,
					searchTerms: [
						value.counterUid,
						counter?.title ?? "",
						value.operation,
						target,
					],
					summary: target,
				};
			},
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
				const label =
					value.playlistUid === undefined
						? "Global playlist"
						: (playlists?.[value.playlistUid]?.title ?? "Playlist not found.");
				return {
					label,
					searchTerms: [
						label,
					],
					summary: "Playlist",
				};
			},
		)
		.with(
			{
				type: "lock",
			},
			(value) => ({
				label: "Lock",
				searchTerms: [
					"lock",
					value.unlock,
				],
				summary: `Keep this Line until ${conditions.find(({ uid }) => uid === value.unlock)?.title ?? "Condition not found"}`,
			}),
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
								items: items ?? new Map(),
							});
				return {
					label: "Move",
					searchTerms: [
						"move",
						target,
					],
					summary: `Move · ${target} · One neighboring step/contact`,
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
				const position =
					value.position === undefined
						? ""
						: ` · (${Number.isNaN(value.position.x) ? "?" : value.position.x}, ${Number.isNaN(value.position.y) ? "?" : value.position.y})`;
				return {
					label: readItemLabelFn(value.itemUid, "No item selected"),
					searchTerms: [
						value.itemUid,
						readItemLabelFn(value.itemUid, ""),
					],
					summary: `${quantity} · ${placement}${value.destination === undefined ? "" : ` · ${readDropDestinationLabelFn(value.destination, spaces)}`}${position}${
						value.target === undefined
							? ""
							: ` · Target: ${readDropTargetLabelFn({
									target: value.target,
									items: items ?? new Map(),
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
					summary: label,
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
	const gates = readOutcomeConditionsFn(outcome);
	return {
		outcome,
		...presentation,
		summary:
			gates === undefined ? presentation.summary : `Conditional · ${presentation.summary}`,
		searchTerms: [
			...presentation.searchTerms,
			...(gates === undefined
				? []
				: OutcomeConditionFields.flatMap((field) => [
						gates[field],
						conditions.find(({ uid }) => uid === gates[field])?.title ?? "",
					])),
		],
	};
};
