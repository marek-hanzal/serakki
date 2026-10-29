import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";

import { match } from "ts-pattern";

import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";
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
	templates,
	playlists,
	readItemLabelFn,
}: {
	readonly outcome: ProductionDraft.Outcome;
	readonly templates: readonly TemplateSchema.Type[] | undefined;
	readonly playlists?: MusicSchema.Type["playlists"];
	readonly readItemLabelFn: (itemUid: string, fallback: string) => string;
}): readOutcomePresentationFn.Output => {
	const ruleLabel = outcome.rules.length === 1 ? "rule" : "rules";
	const ruleSummary = outcome.rules.length === 0 ? "" : ` · ${outcome.rules.length} ${ruleLabel}`;
	const presentation = match(outcome)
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
					summary: `${quantity} · ${placement}${value.space === undefined ? "" : ` · Space ${value.space}`}${position}${ruleSummary}`,
				};
			},
		)
		.with(
			{
				type: "space",
			},
			(value) => {
				const label = readSpaceDestinationLabelFn(value.space, templates);
				return {
					label,
					searchTerms: [
						label,
						...(typeof value.space === "object"
							? [
									value.space.templateUid,
								]
							: []),
					],
					summary: `${label}${ruleSummary}`,
				};
			},
		)
		.with(
			{
				type: "template",
			},
			(value) => {
				const title = templates?.find(({ uid }) => uid === value.templateUid)?.title;
				const label = title ?? "No template selected";
				const target = value.space === undefined ? "" : ` · Space ${value.space}`;
				return {
					label: `${label}${target}`,
					searchTerms: [
						value.templateUid,
						`Template ${title ?? value.templateUid}`,
						...(value.space === undefined
							? []
							: [
									`Space ${value.space}`,
								]),
					],
					summary: `Template${target}${ruleSummary}`,
				};
			},
		)
		.exhaustive();
	return {
		outcome,
		...presentation,
	};
};
