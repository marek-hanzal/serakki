import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";

import { match } from "ts-pattern";

import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { MusicSchema } from "~/game-config/schema/MusicSchema";
import { readSpaceDestinationLabelFn } from "~/space/fn/readSpaceDestinationLabelFn";
import { OutcomeConditionFields } from "~/outcome/constant/OutcomeConditionFields";

export namespace readOutcomePresentationFn {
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
	conditions,
	spaces,
	playlists,
	readItemLabelFn,
}: {
	readonly outcome: OutcomeSchema.Type;
	readonly conditions: readonly ConditionSchema.Type[];
	readonly spaces: readonly SpaceSchema.Type[] | undefined;
	readonly playlists?: MusicSchema.Type["playlists"];
	readonly readItemLabelFn: (itemUid: string, fallback: string) => string;
}): readOutcomePresentationFn.Output => {
	const presentation = match(outcome)
		.with(
			{
				type: "stack",
			},
			(value) => ({
				label: `Stack → ${readItemLabelFn(value.itemUid, "No item selected")}`,
				searchTerms: [
					"stack",
					value.itemUid,
					readItemLabelFn(value.itemUid, ""),
				],
				summary: "Fresh form · Preserve this Item asleep",
			}),
		)
		.with(
			{
				type: "restore",
			},
			() => ({
				label: "Restore predecessor",
				searchTerms: [
					"restore",
					"stack",
					"predecessor",
				],
				summary: "Retire this form · Remove if no predecessor",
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
				type: "move",
			},
			(value) => ({
				label: "Move",
				searchTerms: [
					"move",
					value.distance,
				],
				summary: `Move · ${match(value.distance)
					.with("close", () => "1 cell away")
					.with("near-close", () => "1–2 cells away")
					.with("near", () => "2 cells away")
					.with("far", () => "Any other cell")
					.exhaustive()}`,
			}),
		)
		.with(
			{
				type: "item",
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
					summary: `${quantity} · ${placement}${value.spaceUid === undefined ? "" : ` · ${spaces?.find(({ uid }) => uid === value.spaceUid)?.title ?? value.spaceUid}`}${position}`,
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
	return {
		outcome,
		...presentation,
		searchTerms: [
			...presentation.searchTerms,
			...OutcomeConditionFields.flatMap((field) => [
				outcome[field],
				conditions.find(({ uid }) => uid === outcome[field])?.title ?? "",
			]),
		],
	};
};
