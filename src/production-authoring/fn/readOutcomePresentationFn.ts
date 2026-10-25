import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import type { createTranslatorFn } from "~/translation/fn/createTranslatorFn";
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
	translator,
}: {
	readonly outcome: ProductionDraft.Outcome;
	readonly templates: readonly TemplateSchema.Type[] | undefined;
	readonly playlists?: MusicSchema.Type["playlists"];
	readonly readItemLabelFn: (itemUid: string, fallback: string) => string;
	readonly translator: createTranslatorFn.Translator;
}): readOutcomePresentationFn.Output => {
	const ruleLabel =
		outcome.rules.length === 1 ? translator.textFn("rule") : translator.textFn("rules");
	const ruleSummary = outcome.rules.length === 0 ? "" : ` · ${outcome.rules.length} ${ruleLabel}`;
	const presentation = match(outcome)
		.with(
			{
				type: "playlist",
			},
			(value) => {
				const label =
					value.playlistUid === undefined
						? translator.textFn("Global playlist")
						: (playlists?.[value.playlistUid]?.title ??
							translator.textFn("Playlist not found."));
				return {
					label,
					searchTerms: [
						label,
					],
					summary: `${translator.textFn("Playlist")}${ruleSummary}`,
				};
			},
		)
		.with(
			{
				type: "move",
			},
			(value) => ({
				label: translator.textFn("Move"),
				searchTerms: [
					"move",
					value.distance,
				],
				summary: `${translator.textFn("Move")} · ${translator.textFn(value.distance)}${ruleSummary}`,
			}),
		)
		.with(
			{
				type: "item",
			},
			(value) => {
				const { min, max } = value.quantity;
				const quantity = min === max ? `×${min}` : `×${min}–${max}`;
				const placement =
					value.placement === "drop"
						? translator.textFn("Local drop")
						: translator.textFn("Random");
				const position =
					value.position === undefined
						? ""
						: ` · (${Number.isNaN(value.position.x) ? "?" : value.position.x}, ${Number.isNaN(value.position.y) ? "?" : value.position.y})`;
				return {
					label: readItemLabelFn(value.itemUid, translator.textFn("No item selected")),
					searchTerms: [
						value.itemUid,
						readItemLabelFn(value.itemUid, ""),
					],
					summary: `${quantity} · ${placement}${value.space === undefined ? "" : ` · ${translator.textFn("Space")} ${value.space}`}${position}${ruleSummary}`,
				};
			},
		)
		.with(
			{
				type: "space",
			},
			(value) => {
				const label = readSpaceDestinationLabelFn(
					value.space,
					translator.textFn,
					templates,
				);
				return {
					label,
					searchTerms: [
						readSpaceDestinationLabelFn(value.space, (key) => key, templates),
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
				const label = title ?? translator.textFn("No template selected");
				const target =
					value.space === undefined
						? ""
						: ` · ${translator.textFn("Space")} ${value.space}`;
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
					summary: `${translator.textFn("Template")}${target}${ruleSummary}`,
				};
			},
		)
		.exhaustive();
	return {
		outcome,
		...presentation,
	};
};
