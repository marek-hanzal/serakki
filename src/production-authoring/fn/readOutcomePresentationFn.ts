import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";

import { match } from "ts-pattern";

import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { MusicSchema } from "~/game-config/schema/MusicSchema";
import { readSpaceDestinationLabelFn } from "~/space/fn/readSpaceDestinationLabelFn";

export namespace readOutcomePresentationFn {
	export interface Output {
		readonly outcome: ProductionDraft.Outcome;
		readonly label: string;
		readonly searchTerms: readonly string[];
		readonly summary: string;
	}
}

/** Owns the Studio-facing identity, search and compact summary for one authored outcome. */
export const readOutcomePresentationFn = ({
	outcome,
	spaces,
	playlists,
	readItemLabelFn,
}: {
	readonly outcome: ProductionDraft.Outcome;
	readonly spaces: readonly SpaceSchema.Type[] | undefined;
	readonly playlists?: MusicSchema.Type["playlists"];
	readonly readItemLabelFn: (itemUid: string, fallback: string) => string;
}): readOutcomePresentationFn.Output => {
	const ruleLabel = outcome.rules.length === 1 ? "rule" : "rules";
	const ruleSummary = outcome.rules.length === 0 ? "" : ` · ${outcome.rules.length} ${ruleLabel}`;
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
				summary: `Fresh form · Preserve this Item asleep${ruleSummary}`,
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
				summary: `Retire this form · Remove if no predecessor${ruleSummary}`,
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
					summary: `Playlist${ruleSummary}`,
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
					.exhaustive()}${ruleSummary}`,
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
					summary: `${quantity} · ${placement}${value.spaceUid === undefined ? "" : ` · ${spaces?.find(({ uid }) => uid === value.spaceUid)?.title ?? value.spaceUid}`}${position}${ruleSummary}`,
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
						...(typeof value.space === "object"
							? [
									value.space.spaceUid,
								]
							: []),
					],
					summary: `${label}${ruleSummary}`,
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
					summary: `Reset Space${target}${ruleSummary}`,
				};
			},
		)
		.exhaustive();
	return {
		outcome,
		...presentation,
	};
};
