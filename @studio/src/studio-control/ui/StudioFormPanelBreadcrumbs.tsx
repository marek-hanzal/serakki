import { ChevronRight } from "lucide-react";
import { useContext } from "react";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";
import { LinkButton } from "~/primitive/ui/LinkButton";

/** The latest four steps return through the same live visit owner without touching the draft. */
export const StudioFormPanelBreadcrumbs = ({
	scope,
}: {
	readonly scope: StudioFormPanelsContext.Slot | undefined;
}) => {
	const host = useContext(StudioFormPanelsContext);
	if (host === undefined || scope === undefined) return null;
	const steps = [
		{
			label: host.title,
			slot: undefined,
		},
		...host.active
			.filter((slot) => slot.depth <= scope.depth)
			.map((slot) => ({
				label: slot.label,
				slot,
			})),
	].slice(-4);
	return (
		<div
			className="flex min-w-0 items-center gap-1.5 overflow-hidden text-xs"
			data-ui="StudioFormPanelBreadcrumbs"
		>
			{steps.map(({ label, slot }, index) => (
				<div
					key={slot?.depth ?? 0}
					className="flex min-w-0 items-center gap-1.5"
				>
					{index === 0 ? null : <ChevronRight className="size-3 shrink-0 text-muted" />}
					{slot?.depth === scope.depth ? (
						<span className="truncate text-foreground">{label}</span>
					) : (
						<LinkButton
							data-action={`return to ${label.toLowerCase()}`}
							className="min-w-0 truncate"
							disabled={!host.isCurrentFn(scope)}
							onClick={() => host.returnToFn(scope, slot)}
						>
							{label}
						</LinkButton>
					)}
				</div>
			))}
		</div>
	);
};
