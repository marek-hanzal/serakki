import { isMatching } from "ts-pattern";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { MainActivationIntent } from "~/tile-interaction/type/MainActivationIntent";

export namespace readItemHoverKindFn {
	export type Result = "grab" | "action" | "queue" | "wait";
}

/** An available explicit shortcut previews its action; ordinary running-job hover still waits. */
export const readItemHoverKindFn = (
	item: Pick<TileActorItem, "primaryAction" | "running">,
	intent: MainActivationIntent = "detail",
): readItemHoverKindFn.Result => {
	const available = isMatching(
		{
			primaryAction: {
				kind: "enqueue-default-line",
				canEnqueue: true,
			},
		},
		item,
	);
	if (available && intent === "fill-default-line-queue") return "queue";
	if (available && intent === "primary") return "action";
	if (item.running) return "wait";
	return available ? "action" : "grab";
};
