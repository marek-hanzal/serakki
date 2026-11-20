import { ArrowRight, List, type LucideIcon } from "lucide-react";
import { Button } from "~/primitive/ui/Button";

interface Props {
	readonly label: string;
	readonly summary?: string;
	readonly count?: number;
	readonly icon?: LucideIcon;
	readonly "data-action": string;
	readonly onOpenFn?: () => void;
}

/** A full-width entry into a nested form or collection. */
export const StudioPanelOpenButton = ({
	label,
	summary,
	count,
	icon: Icon = List,
	"data-action": action,
	onOpenFn,
}: Props) => (
	<Button
		data-action={action}
		data-ui="StudioCollectionPanelOpen"
		className="h-[var(--ak-control-min-height)] w-full justify-start gap-3 border border-control-border px-3 py-0 text-left shadow-none"
		disabled={onOpenFn === undefined}
		onClick={onOpenFn}
	>
		<Icon className="size-4 shrink-0 text-accent" />
		<span className="min-w-0 flex-1 truncate">{label}</span>
		{summary === undefined ? null : (
			<span
				className="max-w-[55%] truncate text-right text-sm font-normal text-muted"
				title={summary}
			>
				{summary}
			</span>
		)}
		{count === undefined ? null : <span className="text-xs text-muted">{count}</span>}
		<ArrowRight className="size-4 shrink-0 text-accent" />
	</Button>
);
