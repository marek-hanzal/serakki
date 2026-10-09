import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import { EditorSearchCombobox } from "~/editor-control/ui/EditorSearchCombobox";
import { useTranslator } from "~/translation/ui/useTranslator";
import { PanelsTopLeft } from "lucide-react";

/** Selects a reusable template identity without claiming exclusive use of its layout. */
export const TemplateSelector = ({
	templates,
	value,
	onChangeFn,
	error,
	density = "default",
	disabled = false,
}: {
	readonly templates: readonly TemplateSchema.Type[];
	readonly value: string;
	readonly onChangeFn: (uid: string) => void;
	readonly error?: string;
	readonly density?: "default" | "compact";
	readonly disabled?: boolean;
}) => {
	const translator = useTranslator();
	const options = templates.map((template) => ({
		id: template.uid,
		label: template.title,
		meta: `${template.width} × ${template.height} = ${template.width * template.height} · ${template.board.length} ${translator.textFn("Items")}`,
		terms: [
			template.title,
			template.uid,
		],
	}));

	return (
		<EditorSearchCombobox
			density={density}
			disabled={disabled}
			label={translator.textFn("Template")}
			labelVisible={density !== "compact"}
			placeholder={
				density === "compact"
					? translator.textFn("Template")
					: translator.textFn("Search templates...")
			}
			emptyLabel={translator.textFn("No matching templates")}
			displaySelectedLabel
			value={value}
			error={error}
			onChangeFn={onChangeFn}
			options={options}
			description={
				density === "compact"
					? undefined
					: options.find((option) => option.id === value)?.meta
			}
			renderPreviewFn={() => <PanelsTopLeft className="size-5 text-accent" />}
		/>
	);
};
