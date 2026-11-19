import { Undo2 } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";
import { StudioIconButton } from "~studio/studio-control/ui/StudioIconButton";

interface StudioClearButtonProps
	extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "className" | "type"> {
	readonly "data-action": string;
	readonly "data-ui"?: string;
}

/** Keeps field-value clear actions neutral and aligned with Studio controls. */
export const StudioClearButton = ({
	title = "Clear",
	"data-ui": dataUi = "StudioClearButton",
	...props
}: StudioClearButtonProps) => (
	<StudioIconButton
		{...props}
		type="button"
		tabIndex={-1}
		title={title}
		data-ui={dataUi}
		className="text-muted"
	>
		<Undo2 className="size-4" />
	</StudioIconButton>
);
