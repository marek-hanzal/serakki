import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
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
	const options = templates.map((template) => ({
		id: template.uid,
		label: template.title,
		meta: `${template.width} × ${template.height} = ${template.width * template.height} · ${template.board.length} Items`,
		terms: [
			template.title,
			template.uid,
		],
	}));

	return (
		<StudioSearchCombobox
			density={density}
			disabled={disabled}
			label="Template"
			labelVisible={density !== "compact"}
			placeholder={density === "compact" ? "Template" : "Search templates..."}
			emptyLabel="No matching templates"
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
