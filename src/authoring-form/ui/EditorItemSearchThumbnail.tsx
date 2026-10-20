import { match, P } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { twMerge } from "tailwind-merge";
import type { useEditorItemThumbnailController } from "~/authoring-form/ui/useEditorItemThumbnailController";

import { EditorItemThumbnail } from "~/authoring-form/ui/EditorItemThumbnail";

/** Renders the compact item preview placed beside editor search controls. */
const EditorItemSelectedThumbnail = ({
	className,
	resourceUids,
}: {
	readonly className?: string;
	readonly resourceUids: useEditorItemThumbnailController.Props["resourceUids"];
}) => (
	<EditorItemThumbnail
		className={twMerge("rounded-lg", className)}
		resourceUids={resourceUids}
		size="input"
	/>
);

/** Resolves the appropriate item thumbnail used by shared search combobox slots. */
export const EditorItemSearchThumbnail = ({
	className,
	item,
	selected = false,
}: {
	readonly className?: string;
	readonly item: ItemSchema.Type | undefined;
	readonly selected?: boolean;
}) =>
	match({
		selected,
		item,
	})
		.with(
			{
				selected: true,
			},
			() => (
				<EditorItemSelectedThumbnail
					className={className}
					resourceUids={
						item?.artwork.default ?? [
							"",
						]
					}
				/>
			),
		)
		.with(
			{
				item: undefined,
			},
			() => (
				<EditorItemThumbnail
					className={className}
					resourceUids={[
						"",
					]}
				/>
			),
		)
		.with(
			{
				item: P.nonNullable,
			},
			({ item }) => (
				<EditorItemThumbnail
					className={className}
					resourceUids={item.artwork.default}
					size="lg"
				/>
			),
		)
		.exhaustive();
