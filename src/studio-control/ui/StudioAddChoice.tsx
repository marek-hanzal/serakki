import { Effect } from "effect";
import { ArrowLeft, Plus, X } from "lucide-react";
import type { KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { StudioAddChoiceOptions } from "~/studio-control/ui/StudioAddChoiceOptions";
import { StudioIconButton } from "~/studio-control/ui/StudioIconButton";
import { useStudioAddChoiceController } from "~/studio-control/ui/useStudioAddChoiceController";
import { ModalStyle } from "~/ui/constant/ModalStyle";
import { hasModifierKeyFn } from "~/ui/fn/hasModifierKeyFn";
import { readTopOverlayFx } from "~/ui/fx/readTopOverlayFx";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";
import { LinkButton } from "~/ui/ui/LinkButton";
import { Scrollable } from "~/ui/ui/Scrollable";
import { useOverlayFocus } from "~/ui/ui/useOverlayFocus";

interface StudioAddChoiceProps extends useStudioAddChoiceController.Props {
	readonly title: string;
	readonly "data-action"?: string;
	readonly dataUi?: string;
}

const StudioAddChoiceDialog = ({
	title,
	options,
	onChooseFn,
	onCloseFn,
	restoreFocusFn,
	backChoiceFn,
}: StudioAddChoiceProps & {
	readonly onChooseFn: (option: ActionMenuOption) => void;
	readonly onCloseFn: () => void;
	readonly restoreFocusFn: () => void;
	readonly backChoiceFn?: () => void;
}) => {
	const focus = useOverlayFocus({
		onCloseFn,
		restoreFocusFn,
	});
	const chooseFn = (option: ActionMenuOption) => {
		const overlay = focus.overlayRef.current;
		if (overlay !== null && Effect.runSync(readTopOverlayFx(overlay.ownerDocument)) === overlay)
			onChooseFn(option);
	};
	const onShortcutKeyDownFn = (event: KeyboardEvent<HTMLDivElement>) => {
		if (event.defaultPrevented || hasModifierKeyFn(event) || !/^[1-9]$/.test(event.key)) return;
		const overlay = focus.overlayRef.current;
		if (overlay === null || Effect.runSync(readTopOverlayFx(overlay.ownerDocument)) !== overlay)
			return;
		event.preventDefault();
		event.stopPropagation();
		event.nativeEvent.stopImmediatePropagation();
		if (event.repeat || event.nativeEvent.isComposing) return;
		const option = options[Number(event.key) - 1];
		if (option !== undefined) chooseFn(option);
	};
	return createPortal(
		<div
			data-ui="StudioAddChoiceBackdrop"
			data-ui-overlay-layer="modal"
			ref={focus.overlayRef}
			tabIndex={-1}
			onKeyDownCapture={onShortcutKeyDownFn}
			onKeyDown={focus.onKeyDownFn}
			onPointerDown={(event) => {
				if (event.target === event.currentTarget) onCloseFn();
			}}
			className={`fixed inset-0 z-[100] grid place-items-center ${ModalStyle.backdrop} p-[var(--ak-viewport-padding)]`}
		>
			<section
				data-ui="StudioAddChoiceDialog"
				className={`${ModalStyle.panel} grid max-h-[calc(100dvh-3rem)] w-full max-w-2xl grid-rows-[auto_minmax(0,1fr)_auto] gap-4 p-[var(--ak-modal-padding)]`}
			>
				<header className="flex items-center gap-3">
					<Plus className="size-5 shrink-0 text-accent" />
					<h2 className="text-lg font-semibold">{title}</h2>
					<LinkButton
						data-action="close add choices"
						onClick={onCloseFn}
						title="Close"
						className="ml-auto inline-flex size-8 items-center justify-center no-underline"
					>
						<X className="size-5" />
					</LinkButton>
				</header>
				<Scrollable
					data-ui="StudioAddChoiceList"
					className="grid max-h-[30rem] gap-2 pr-2"
				>
					{backChoiceFn === undefined ? null : (
						<LinkButton
							data-action="back to creation choices"
							className="flex w-fit items-center gap-2 text-sm text-muted"
							onClick={() => {
								backChoiceFn();
								focus.overlayRef.current?.focus();
							}}
						>
							<ArrowLeft className="size-4 text-accent" /> Back to choices
						</LinkButton>
					)}
					<StudioAddChoiceOptions
						options={options}
						onChooseFn={chooseFn}
					/>
				</Scrollable>
				<footer className="flex items-center gap-4">
					<LinkButton
						data-action="cancel add choice"
						onClick={onCloseFn}
						className="inline-flex items-center gap-1.5"
					>
						<X className="size-4" />
						Cancel
					</LinkButton>
				</footer>
			</section>
		</div>,
		document.body,
	);
};

/** Domain-owned choices share one modal; direct single-item additions keep their own button. */
export const StudioAddChoice = ({
	title,
	options,
	groups,
	"data-action": dataAction = "open add choices",
	dataUi = "StudioAddChoiceTrigger",
}: StudioAddChoiceProps) => {
	const controller = useStudioAddChoiceController({
		options,
		groups,
	});
	return (
		<>
			<StudioIconButton
				data-action={dataAction}
				data-ui={dataUi}
				ref={controller.triggerRef}
				disabled={controller.disabled}
				onClick={controller.openFn}
				title={title}
			>
				<Plus className="size-5" />
			</StudioIconButton>
			{controller.dialog === undefined ? null : (
				<StudioAddChoiceDialog
					title={controller.dialog.title ?? title}
					options={controller.dialog.options}
					backChoiceFn={controller.dialog.backFn}
					onChooseFn={controller.dialog.chooseFn}
					onCloseFn={controller.dialog.closeFn}
					restoreFocusFn={controller.dialog.restoreFocusFn}
				/>
			)}
		</>
	);
};
