import { ModalStyle } from "~/primitive/constant/ModalStyle";
import { useAtomSet } from "@effect/atom-react";
import { motion } from "motion/react";
import { ViewTransition } from "react";
import "./item-detail-transitions.css";
import { X } from "lucide-react";
import { match } from "ts-pattern";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import { ItemDetailScene } from "~/item-detail/ui/ItemDetailScene";
import { useItemDetailFocus } from "~/item-detail/ui/useItemDetailFocus";

const itemDetailTransition = {
	duration: 0.22,
	ease: [
		0.22,
		1,
		0.36,
		1,
	] as const,
};

const OpenItemDetailDialog = ({
	itemDetail,
	state,
}: {
	readonly itemDetail: ItemDetailControl;
	readonly state: Exclude<
		ItemDetailControl.State,
		{
			readonly phase: "closed";
		}
	>;
}) => {
	// The controller owns the close command's settlement and surfaces its lifecycle causes.
	const closeItemDetailFn = useAtomSet(itemDetail.closeAtom);
	const focus = useItemDetailFocus({
		phase: state.phase,
		origin: state.target.origin,
		restoreFocus: state.phase === "exiting" ? state.restoreFocus : true,
		focusKey: `runtime:${state.target.itemId}`,
	});
	const disabled = state.phase === "exiting";
	const transition =
		state.phase === "exiting"
			? {
					...itemDetailTransition,
					delay: state.exitDelayMs / 1000,
				}
			: itemDetailTransition;
	// Settles only the enter/exit generation whose animation just completed.
	const completeMotionPhaseFn = () => {
		match(state)
			.with(
				{
					phase: "entering",
				},
				({ generation }) => RendererRuntime.runSync(itemDetail.completeEnterFx(generation)),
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
				({ generation }) => RendererRuntime.runSync(itemDetail.completeExitFx(generation)),
			)
			.exhaustive();
	};
	return (
		<ViewTransition
			update="serakki-item-detail"
			enter="none"
			exit="none"
		>
			<motion.div
				className={`absolute inset-0 z-[70] grid cursor-default place-items-center overflow-hidden ${ModalStyle.backdrop} p-[var(--ak-viewport-padding)] text-overlay-foreground`}
				data-ui="ItemDetailBackdrop"
				data-phase={state.phase}
				data-ui-cursor={disabled ? "default" : "back"}
				initial={{
					opacity: 0,
				}}
				animate={{
					opacity: disabled ? 0 : 1,
				}}
				transition={transition}
				onPointerDown={(event) => {
					if (event.target !== event.currentTarget || state.phase === "exiting") return;
					closeItemDetailFn(undefined);
				}}
			>
				<motion.div
					ref={focus.overlayRef}
					className={`${ModalStyle.panel} relative flex h-[90%] max-h-full w-[90%] max-w-full cursor-default flex-col overflow-hidden has-[[data-ui=ItemDetailPanel][data-ui-interface=default]]:w-[var(--ak-item-detail-default-modal-width)]`}
					data-ui="ItemDetailModal"
					onContextMenu={(event) => {
						event.preventDefault();
						event.stopPropagation();
						if (!disabled) closeItemDetailFn(undefined);
					}}
					data-runtime-id={state.target.itemId}
					initial={{
						opacity: 0,
					}}
					animate={{
						opacity: disabled ? 0 : 1,
					}}
					transition={transition}
					onAnimationComplete={completeMotionPhaseFn}
				>
					<button
						data-action="close item detail"
						type="button"
						className="absolute top-1 right-1 z-10 grid size-14 cursor-pointer place-items-center bg-transparent text-foreground opacity-60 transition-opacity hover:opacity-100 disabled:cursor-not-allowed"
						data-ui="ItemDetailCloseButton"
						disabled={disabled}
						onClick={() => closeItemDetailFn(undefined)}
					>
						<X className="size-10" />
					</button>
					<ItemDetailScene
						generation={state.generation}
						disabled={disabled}
						target={state.target}
					/>
				</motion.div>
			</motion.div>
		</ViewTransition>
	);
};

/** Renders the one active Item Detail modal over the unchanged tile scene. */
export const ItemDetailDialog = () => {
	const itemDetail = useItemDetailControl();
	return itemDetail.state.phase === "closed" ? null : (
		<OpenItemDetailDialog
			itemDetail={itemDetail}
			state={itemDetail.state}
		/>
	);
};
