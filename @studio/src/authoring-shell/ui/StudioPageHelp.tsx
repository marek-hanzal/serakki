import { Scrollable } from "~/primitive/ui/Scrollable";
import { ModalStyle } from "~/primitive/constant/ModalStyle";
import type { ReactNode } from "react";

export namespace StudioPageHelp {
	export interface Content {
		readonly content: ReactNode;
		readonly title: ReactNode;
	}
}

import { CircleHelp, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { createPortal } from "react-dom";

import { LinkButton } from "~/primitive/ui/LinkButton";
import { useOverlayFocus } from "~/primitive/ui/useOverlayFocus";
import { useStudioPageHelpController } from "~studio/authoring-shell/ui/useStudioPageHelpController";

const StudioPageHelpTransition = {
	duration: 0.18,
	ease: [
		0.22,
		1,
		0.36,
		1,
	] as const,
};

const StudioPageHelpDialog = ({
	content,
	title,
	onCloseFn,
	restoreFocusFn,
}: StudioPageHelp.Content & {
	readonly onCloseFn: () => void;
	readonly restoreFocusFn: () => void;
}) => {
	const focus = useOverlayFocus({
		onCloseFn,
		restoreFocusFn,
	});
	return (
		<motion.div
			animate={{
				opacity: 1,
			}}
			className={`fixed inset-0 z-[100] grid place-items-center ${ModalStyle.backdrop} p-[var(--ak-viewport-padding)]`}
			data-ui="StudioPageHelpBackdrop"
			data-ui-overlay-layer="modal"
			ref={focus.overlayRef}
			tabIndex={-1}
			onKeyDown={focus.onKeyDownFn}
			exit={{
				opacity: 0,
			}}
			initial={{
				opacity: 0,
			}}
			onPointerDown={(event) => {
				if (event.currentTarget === event.target) onCloseFn();
			}}
			transition={StudioPageHelpTransition}
		>
			<motion.div
				animate={{
					opacity: 1,
				}}
				className={`${ModalStyle.panel} grid max-h-[calc(100dvh-3rem)] w-full max-w-3xl grid-rows-[auto_minmax(0,1fr)] p-[var(--ak-modal-padding)]`}
				data-ui="StudioPageHelpDialog"
				exit={{
					opacity: 0,
				}}
				initial={{
					opacity: 0,
				}}
				transition={StudioPageHelpTransition}
			>
				<div className="flex items-center gap-3">
					<CircleHelp className="size-6 shrink-0 text-accent" />
					<h2 className="text-lg font-semibold">{title}</h2>
					<LinkButton
						data-action="close page help"
						className="ml-auto inline-flex size-8 shrink-0 items-center justify-center no-underline"
						data-ui="StudioPageHelpClose"
						onClick={onCloseFn}
						title="Close"
					>
						<X className="size-5" />
					</LinkButton>
				</div>
				<Scrollable className="mt-4 grid min-h-0 gap-3 pr-1 text-sm leading-6 text-muted">
					{content}
				</Scrollable>
			</motion.div>
		</motion.div>
	);
};

/** Presents optional page-owned guidance from the shared Studio header. */
export const StudioPageHelp = ({ content, title }: StudioPageHelp.Content) => {
	const controller = useStudioPageHelpController();
	return (
		<>
			<LinkButton
				data-action="open page help"
				tabIndex={-1}
				className="inline-flex size-9 items-center justify-center text-foreground no-underline hover:text-accent"
				data-ui="StudioPageHelpOpen"
				title="Page help"
				ref={controller.triggerRef}
				onClick={controller.openFn}
			>
				<CircleHelp className="size-5" />
			</LinkButton>
			{createPortal(
				<AnimatePresence>
					{controller.dialog === undefined ? null : (
						<StudioPageHelpDialog
							content={content}
							key={controller.dialog.key}
							title={title}
							onCloseFn={controller.dialog.closeFn}
							restoreFocusFn={controller.dialog.restoreFocusFn}
						/>
					)}
				</AnimatePresence>,
				document.body,
			)}
		</>
	);
};
