import { useCallback } from "react";
import { match } from "ts-pattern";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";

const visibleDialog = {
	opacity: 1,
};

const exitingDialog = {
	opacity: 0,
};

export namespace useItemDetailMotion {
	export interface Props {
		readonly state: Exclude<
			ItemDetailControl.State,
			{
				readonly phase: "closed";
			}
		>;
	}

	export interface Output {
		readonly backdropOpacity: number;
		readonly completeMotionPhaseFn: () => void;
		readonly dialog: typeof visibleDialog | typeof exitingDialog;
	}
}

/** Settles only the enter/exit generation whose animation just completed. */
export const useItemDetailMotion = ({
	state,
}: useItemDetailMotion.Props): useItemDetailMotion.Output => {
	const itemDetail = useItemDetailControl();
	const completeMotionPhaseFn = useCallback(() => {
		match(state)
			.with(
				{
					phase: "entering",
				},
				({ generation }) => {
					RendererRuntime.runSync(itemDetail.completeEnterFx(generation));
				},
			)
			.with(
				{
					phase: "open",
				},
				() => undefined,
			)
			.with(
				{
					phase: "exiting",
				},
				({ generation }) => {
					RendererRuntime.runSync(itemDetail.completeExitFx(generation));
				},
			)
			.exhaustive();
	}, [
		itemDetail,
		state,
	]);

	const visual = match(state)
		.with(
			{
				phase: "entering",
			},
			{
				phase: "open",
			},
			() => ({
				backdropOpacity: 1,
				dialog: visibleDialog,
			}),
		)
		.with(
			{
				phase: "exiting",
			},
			() => ({
				backdropOpacity: 0,
				dialog: exitingDialog,
			}),
		)
		.exhaustive();

	return {
		backdropOpacity: visual.backdropOpacity,
		completeMotionPhaseFn,
		dialog: visual.dialog,
	};
};
