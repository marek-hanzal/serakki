import { ListMusic, PanelsTopLeft } from "lucide-react";
import { match } from "ts-pattern";
import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";
import { StudioCollectionOption } from "~/studio-control/ui/StudioCollectionOption";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { readOutcomePresentationFn } from "~/production-authoring/fn/readOutcomePresentationFn";

/** Item thumbnails collapse repeated identities; navigation and template occurrences remain ordered. */
const readOutcomePreviewsFn = (entries: readonly readOutcomePresentationFn.Output[]) => {
	const itemUids = new Set<IdSchema.Type>();
	const spaces: string[] = [];
	const templates: string[] = [];
	const playlists: string[] = [];
	for (const { outcome, label } of entries) {
		match(outcome)
			.with(
				{
					type: "playlist",
				},
				() => {
					playlists.push(label);
				},
			)
			.with(
				{
					type: "move",
				},
				() => {
					spaces.push(label);
				},
			)
			.with(
				{
					type: "item",
				},
				({ itemUid }) => {
					itemUids.add(itemUid);
				},
			)
			.with(
				{
					type: "space",
				},
				() => {
					spaces.push(label);
				},
			)
			.with(
				{
					type: "template",
				},
				() => {
					templates.push(label);
				},
			)
			.exhaustive();
	}
	return {
		itemUids: [
			...itemUids,
		],
		spaces,
		templates,
		playlists,
	};
};

/** Renders the parent's projection without resolving labels or interpreting rules a second time. */
export const OutcomeOption = ({
	label,
	entries,
	items,
	summary,
}: {
	readonly label: string;
	readonly entries: readonly readOutcomePresentationFn.Output[];
	readonly items: GameConfig["itemById"];
	readonly summary?: string;
}) => {
	const previews = readOutcomePreviewsFn(entries);
	return (
		<StudioCollectionOption
			label={label}
			details={
				summary === undefined ? undefined : (
					<span className="text-xs text-subtle">{summary}</span>
				)
			}
		>
			{previews.itemUids.map((id) => (
				<StudioItemThumbnail
					key={id}
					size="md"
					className="rounded-md"
					materialUids={
						items.get(id)?.artwork.default ?? [
							"",
						]
					}
				/>
			))}
			{previews.spaces.map((space, index) => (
				<span
					key={`space:${index}`}
					className="text-xs"
				>
					{space}
				</span>
			))}
			{previews.templates.map((template, index) => (
				<span
					key={`template:${index}`}
					className="flex items-center gap-1 text-xs"
				>
					<PanelsTopLeft className="size-4" />
					{template}
				</span>
			))}
			{previews.playlists.map((playlist, index) => (
				<span
					key={`playlist:${index}`}
					className="flex items-center gap-1 text-xs"
				>
					<ListMusic className="size-4" />
					{playlist}
				</span>
			))}
		</StudioCollectionOption>
	);
};
