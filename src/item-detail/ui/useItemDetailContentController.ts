import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";

import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import type { readItemLinePresentationFx } from "~/item-detail/fx/readItemLinePresentationFx";

export namespace useItemDetailContentController {
	export interface Props {
		readonly ui: ItemSchema.Type["ui"] | undefined;
		readonly disabled: boolean;
		readonly target: ItemDetailControl.Target;
		readonly generation: number;
		readonly presentedTargetRef: RefObject<string | undefined>;
	}

	export interface Output {
		readonly contentRef: RefObject<HTMLDivElement | null>;
		readonly disabled: boolean;
		readonly canSubmitFn: (props: readItemLinePresentationFx.Props) => boolean;
	}
}

/** Fresh navigation aligns to Lines below the header; automatic changes keep the native scroll. */
export const useItemDetailContentController = ({
	ui,
	disabled,
	target,
	generation,
	presentedTargetRef,
}: useItemDetailContentController.Props): useItemDetailContentController.Output => {
	const game = useGameEngine();
	const active = !disabled;
	const { isTargetCurrentFn } = useItemDetailControl();
	const canSubmitFn = useCallback(
		(props: readItemLinePresentationFx.Props) => {
			if (!active) return false;
			if (
				target.kind !== "runtime" ||
				target.removedAtSequence !== undefined ||
				target.itemId !== props.ownerItemId
			)
				return false;
			if (!isTargetCurrentFn(target, generation)) return false;
			const detail = game.getViewFn().view.detail;
			if (
				detail?.watchId !== target.watchId ||
				detail.target.kind !== "live" ||
				detail.target.itemId !== props.ownerItemId
			)
				return false;
			if (props.defaultOnly && detail.defaultExecutionUid !== props.executionUid)
				return false;
			if (
				props.jobId !== undefined &&
				detail.detachedJobs.some(
					(job) =>
						job.jobId === props.jobId &&
						job.executionUid === props.executionUid &&
						job.canCancel,
				)
			)
				return true;
			const line = detail.lines.find((line) => line.executionUid === props.executionUid);
			return (
				line !== undefined &&
				line.enabled &&
				(props.jobId === undefined || line.work.jobId === props.jobId)
			);
		},
		[
			game,
			active,
			target,
			generation,
			isTargetCurrentFn,
		],
	);
	const contentRef = useRef<HTMLDivElement>(null);
	// Abandoning a replacement can re-enable this same DOM; preserve its manually chosen scroll.
	const initializedRef = useRef(false);
	const targetKey = `${target.kind}:${target.kind === "runtime" ? target.itemId : target.itemUid}`;
	const preserveScroll = target.kind === "runtime" && target.preserveScroll === true;
	useLayoutEffect(() => {
		if (!active || ui === undefined || initializedRef.current) return;
		initializedRef.current = true;
		const previousTargetKey = presentedTargetRef.current;
		presentedTargetRef.current = targetKey;
		if (previousTargetKey !== undefined && (preserveScroll || previousTargetKey === targetKey))
			return;
		const content = contentRef.current;
		const panel = content?.parentElement;
		const lines = content?.querySelector<HTMLElement>('[data-ui="ItemLines"]');
		if (!panel || !lines?.querySelector('[data-ui="ItemProductionRow"]')) return;
		const header = content.querySelector<HTMLElement>('[data-ui="ItemDetailHeader"]');
		// Lines share the positioned Default host; native offsets exclude transient row layout transforms.
		panel.scrollTop = lines.offsetTop - (header?.offsetHeight ?? 0);
	}, [
		active,
		ui,
		targetKey,
		preserveScroll,
		presentedTargetRef,
	]);
	return {
		contentRef,
		disabled: !active,
		canSubmitFn,
	};
};
