import { ArrowRight, List, type LucideIcon } from "lucide-react";
import { Button } from "~/ui/ui/Button";

interface Props {
	readonly label: string;
	readonly count?: number;
	readonly icon?: LucideIcon;
	readonly "data-action": string;
	readonly onOpenFn: () => void;
}

/** A full-width entry into a nested form or collection. */
export const StudioPanelOpenButton = ({
	label,
	count,
	icon: Icon = List,
	"data-action": action,
	onOpenFn,
}: Props) => (
	<Button
		data-action={action}
		data-ui="StudioCollectionPanelOpen"
		className="w-full justify-start gap-3 border border-control-border px-3 text-left shadow-none"
		onClick={onOpenFn}
	>
		<Icon className="size-4 shrink-0 text-accent" />
		<span className="min-w-0 flex-1">{label}</span>
		{count === undefined ? null : <span className="text-xs text-muted">{count}</span>}
		<ArrowRight className="size-4 shrink-0 text-accent" />
	</Button>
);
