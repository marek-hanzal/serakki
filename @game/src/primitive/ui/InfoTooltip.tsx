import type { ReactNode } from "react";
import { Info } from "lucide-react";

import { Tooltip } from "~/primitive/ui/Tooltip";

interface InfoTooltipProps {
	readonly content: ReactNode;
}

/** Renders the contextual-help affordance beside Game and Studio controls. */
export const InfoTooltip = ({ content }: InfoTooltipProps) => (
	<Tooltip content={content}>
		<button
			data-action="show help"
			type="button"
			tabIndex={-1}
			data-ui="InfoTooltip"
			className="grid size-5 min-h-0 min-w-0 shrink-0 cursor-help place-items-center rounded-full border-0 bg-transparent p-0 text-muted hover:text-foreground"
			onClick={(event) => {
				event.preventDefault();
				event.stopPropagation();
			}}
		>
			<Info className="size-4" />
		</button>
	</Tooltip>
);
