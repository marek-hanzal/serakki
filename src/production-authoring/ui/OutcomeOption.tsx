import { PanelsTopLeft } from "lucide-react";
import { match } from "ts-pattern";

import { EditorItemThumbnail } from "~/authoring-form/ui/EditorItemThumbnail";
import { EditorCollectionOption } from "~/editor-control/ui/EditorCollectionOption";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { OutcomePresentation } from "~/production-authoring/fn/readOutcomePresentationFn";

/** Item thumbnails collapse repeated identities; navigation and template occurrences remain ordered. */
const readOutcomePreviewsFn = (entries: readonly OutcomePresentation[]) => {
	const itemUids = new Set<IdSchema.Type>();
	const spaces: string[] = [];
	const templates: string[] = [];
	for (const { outcome, label } of entries) {
		match(outcome)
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
	readonly entries: readonly OutcomePresentation[];
	readonly items: GameConfigSchema.Type["items"];
	readonly summary?: string;
}) => {
	const previews = readOutcomePreviewsFn(entries);
	return (
		<EditorCollectionOption
			label={label}
			details={
				summary === undefined ? undefined : (
					<span className="text-xs text-subtle">{summary}</span>
				)
			}
		>
			{previews.itemUids.map((id) => (
				<EditorItemThumbnail
					key={id}
					size="md"
					className="rounded-md"
					resourceUids={
						items[id]?.artwork.default ?? [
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
		</EditorCollectionOption>
	);
};
