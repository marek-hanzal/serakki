import { WandSparkles } from "lucide-react";
import { StudioFormError } from "~studio/authoring-session/ui/StudioFormError";
import { useOptimizeItemsController } from "~studio/item-authoring/ui/useOptimizeItemsController";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { Tooltip } from "~/primitive/ui/Tooltip";

interface OptimizeItemsProps extends useOptimizeItemsController.Props {}

/** Whole-catalogue action stays beside the list help, independently of visible search results. */
export const OptimizeItems = ({ project }: OptimizeItemsProps) => {
	const controller = useOptimizeItemsController({
		project,
	});
	return (
		<div
			className="flex items-center gap-3"
			data-ui="StudioOptimizeItems"
		>
			{controller.count === undefined ? null : (
				<span className="text-xs text-muted">
					Optimized {controller.count} {controller.count === 1 ? "Item" : "Items"}.
				</span>
			)}
			{controller.error === undefined ? null : <StudioFormError error={controller.error} />}
			<Tooltip content="Simplify outcome structures for every Item in this project.">
				<LinkButton
					data-action="optimize all items"
					className="inline-flex items-center gap-1.5 text-sm text-muted"
					disabled={controller.disabled}
					cursorIntent={controller.pending ? "progress" : undefined}
					onClick={controller.optimizeFn}
				>
					<WandSparkles className="size-4" />
					{controller.pending ? "Optimizing…" : "Optimize"}
				</LinkButton>
			</Tooltip>
		</div>
	);
};
