import { StudioItemReferenceControl } from "~studio/authoring-form/ui/StudioItemReferenceControl";
import { ResourceReferenceControl } from "~studio/authoring-form/ui/ResourceReferenceControl";
import { useNoteLinkPickersController } from "~studio/project-note/ui/useNoteLinkPickersController";

interface NoteLinkPickersProps extends useNoteLinkPickersController.Props {}

/** Adds note relationships immediately; selected links are rendered below both pickers. */
export const NoteLinkPickers = ({
	itemUids,
	resourceUids,
	disabled,
	onItemUidsChangeFn,
	onResourceUidsChangeFn,
}: NoteLinkPickersProps) => {
	const { includeItemFn, includeResourceFn, addItemFn, addResourceFn } =
		useNoteLinkPickersController({
			itemUids,
			resourceUids,
			disabled,
			onItemUidsChangeFn,
			onResourceUidsChangeFn,
		});
	return (
		<fieldset
			className="grid min-w-0 gap-3"
			disabled={disabled}
			data-ui="StudioNoteLinkPickers"
		>
			{/* A selection settles each picker; begin a fresh search after changing links. */}
			<StudioItemReferenceControl
				showSelectedPreview={false}
				key={`items:${itemUids.length}`}
				label="Link item"
				value={0}
				includeItemFn={includeItemFn}
				onChangeFn={addItemFn}
			/>
			<ResourceReferenceControl
				showSelectedPreview={false}
				emptyLabel="No resources match this search."
				key={`resources:${resourceUids.length}`}
				label="Link resource"
				value={0}
				includeResourceFn={includeResourceFn}
				onChangeFn={addResourceFn}
			/>
		</fieldset>
	);
};
