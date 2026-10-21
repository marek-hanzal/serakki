import { useTranslator } from "~/translation/ui/useTranslator";

import { StudioItemReferenceControl } from "~/authoring-form/ui/StudioItemReferenceControl";
import { ResourceReferenceControl } from "~/authoring-form/ui/ResourceReferenceControl";
import { useNoteLinkPickersController } from "~/project-note/ui/useNoteLinkPickersController";

interface NoteLinkPickersProps extends useNoteLinkPickersController.Props {}

/** Adds note relationships immediately; selected links are rendered below both pickers. */
export const NoteLinkPickers = ({
	itemUids,
	resourceUids,
	disabled,
	onItemUidsChangeFn,
	onResourceUidsChangeFn,
}: NoteLinkPickersProps) => {
	const translator = useTranslator();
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
				label={translator.textFn("Link item")}
				value=""
				includeItemFn={includeItemFn}
				onChangeFn={addItemFn}
			/>
			<ResourceReferenceControl
				showSelectedPreview={false}
				emptyLabel={translator.textFn("No resources match this search.")}
				key={`resources:${resourceUids.length}`}
				label={translator.textFn("Link resource")}
				value=""
				includeResourceFn={includeResourceFn}
				onChangeFn={addResourceFn}
			/>
		</fieldset>
	);
};
