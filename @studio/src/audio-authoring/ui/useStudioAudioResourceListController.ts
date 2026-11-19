import type { z } from "zod";
import { useLayoutEffect, useRef, type DragEvent, type RefObject } from "react";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";

export namespace useStudioAudioResourceListController {
	export interface Props {
		readonly resources: ReadonlyArray<z.infer<typeof ResourceProjectionSchema>>;
		readonly revealedResource?: {
			readonly id: number;
		};
		readonly onResourceDragStartFn?: (
			event: DragEvent<HTMLLIElement>,
			resourceUid: number,
		) => void;
		readonly onResourceDragEndFn?: () => void;
	}
	export interface Output {
		readonly selectedRowRef: RefObject<HTMLLIElement | null>;
		readonly dragStartFn: (event: DragEvent<HTMLLIElement>, resourceUid: number) => void;
		readonly dragEndFn: (event: DragEvent<HTMLLIElement>) => void;
	}
}

/** Owns row reveal and native drag snapshots; the caller retains drag admission and resource truth. */
export const useStudioAudioResourceListController = ({
	resources,
	revealedResource,
	onResourceDragStartFn,
	onResourceDragEndFn,
}: useStudioAudioResourceListController.Props): useStudioAudioResourceListController.Output => {
	const selectedRowRef = useRef<HTMLLIElement>(null);
	useLayoutEffect(() => {
		selectedRowRef.current?.scrollIntoView({
			block: "nearest",
		});
	}, [
		revealedResource,
		resources,
	]);
	return {
		selectedRowRef,
		dragStartFn: (event, resourceUid) => {
			// The browser captures the row before React can commit drag presentation.
			event.currentTarget.setAttribute("data-ui-dragging", "true");
			onResourceDragStartFn?.(event, resourceUid);
		},
		dragEndFn: (event) => {
			event.currentTarget.removeAttribute("data-ui-dragging");
			onResourceDragEndFn?.();
		},
	};
};
