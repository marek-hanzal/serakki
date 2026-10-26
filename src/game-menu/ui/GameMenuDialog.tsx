import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { GameSaveMenu } from "~/game-menu/ui/GameSaveMenu";
import { RotateCcw } from "lucide-react";
import { motion } from "motion/react";

import type { Game } from "~/installed-game/type/Game";
import { useCheatAvailability } from "~/application-settings/ui/useCheatAvailability";
import { Button } from "~/ui/ui/Button";
import { DangerButton } from "~/ui/ui/DangerButton";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import type { useGameMenuActions } from "~/game-menu/ui/useGameMenuActions";
import { useGameMenuDialogController } from "~/game-menu/ui/useGameMenuDialogController";
import { useGameSaveMenuController } from "~/game-menu/ui/useGameSaveMenuController";

const gameMenuBackdropViewTransitionName = "serakki-game-menu-backdrop";
const gameMenuDialogViewTransitionName = "serakki-game-menu-dialog";

const gameMenuTransition = {
	duration: 0.5,
	ease: [
		0.22,
		1,
		0.36,
		1,
	] as const,
};

interface GameMenuDialogProps extends useGameMenuDialogController.Props {
	readonly game: Game;
	readonly actions: useGameMenuActions.Output;
}

/** Composes menu actions, focus, and motion into the active overlay presentation. */
export const GameMenuDialog = ({ game, phase, actions }: GameMenuDialogProps) => {
	const { translate } = useGameTranslation();

	const cheatAvailability = useCheatAvailability();
	const controller = useGameMenuDialogController({
		game,
		phase,
	});
	const actionCursorIntent = actions.pending ? "wait" : undefined;
	const saveMenu = useGameSaveMenuController({
		disabled: actions.actionDisabled,
		onLoadFn: actions.requestLoadFn,
	});

	return (
		<motion.div
			className="absolute inset-0 z-[80] grid cursor-default place-items-center overflow-hidden bg-overlay/95 p-[var(--ak-viewport-padding)] text-overlay-foreground"
			data-ui="GameMenuBackdrop"
			data-phase={phase}
			style={{
				viewTransitionName: gameMenuBackdropViewTransitionName,
			}}
			initial={{
				opacity: 0,
			}}
			animate={{
				opacity: controller.backdropOpacity,
			}}
			transition={gameMenuTransition}
		>
			<motion.div
				ref={controller.overlayRef}
				className="max-h-full w-full max-w-sm cursor-default overflow-y-auto rounded-2xl border border-line-strong bg-modal p-[var(--ak-panel-padding)] text-foreground shadow-2xl outline-none"
				data-ui="GameMenu"
				hidden={saveMenu.open}
				inert={saveMenu.open}
				style={{
					viewTransitionName: gameMenuDialogViewTransitionName,
				}}
				initial={{
					opacity: 0,
					scale: 0.975,
					y: 8,
					filter: "blur(6px)",
				}}
				animate={controller.dialog}
				transition={gameMenuTransition}
				onAnimationComplete={controller.completeMotionPhaseFn}
			>
				<h2 className="mb-4 text-center text-lg font-semibold">{translate("Game menu")}</h2>

				<div className="grid gap-2">
					<PrimaryButton
						data-action="return to game"
						className="w-full"
						cursorIntent={actionCursorIntent}
						disabled={actions.actionDisabled}
						onClick={() => void actions.closeFn()}
					>
						{translate("Return to game")}
					</PrimaryButton>
					{actions.requestSettingsFn === undefined ? null : (
						<Button
							data-action="open settings"
							className="w-full shadow-none"
							cursorIntent={actionCursorIntent}
							disabled={actions.actionDisabled}
							onClick={actions.requestSettingsFn}
						>
							{translate("Settings")}
						</Button>
					)}
					{cheatAvailability.available && actions.requestCheatsFn !== undefined ? (
						<Button
							data-action="open cheats"
							className="w-full shadow-none"
							cursorIntent={actionCursorIntent}
							disabled={actions.actionDisabled}
							onClick={actions.requestCheatsFn}
						>
							{translate("Cheats")}
						</Button>
					) : null}
					<Button
						data-action="return to main menu"
						className="w-full shadow-none"
						cursorIntent={actionCursorIntent}
						disabled={actions.actionDisabled}
						onClick={actions.requestMainMenuFn}
					>
						{translate("Main Menu")}
					</Button>

					<div className="my-2 border-t border-line" />

					<Button
						data-action="save game"
						className="w-full shadow-none"
						cursorIntent={actionCursorIntent}
						disabled={actions.actionDisabled}
						onClick={actions.requestSaveFn}
						title={translate("Save · F5")}
					>
						{translate("Save")}
					</Button>
					<Button
						data-action="open save slots"
						ref={saveMenu.triggerRef}
						className="w-full shadow-none"
						cursorIntent={actionCursorIntent}
						disabled={actions.actionDisabled}
						onClick={saveMenu.openFn}
					>
						{translate("Load")}
					</Button>
					{actions.requestSaveAndExitFn === undefined ? null : (
						<Button
							data-action="save and exit"
							className="w-full shadow-none"
							cursorIntent={actionCursorIntent}
							disabled={actions.actionDisabled}
							onClick={actions.requestSaveAndExitFn}
						>
							{translate("Save and exit")}
						</Button>
					)}

					<div className="my-2 border-t border-line" />

					<section data-ui="GameMenuStartOver">
						{actions.confirmingReset ? (
							<div className="grid gap-2 rounded-xl border border-danger/35 bg-danger/5 p-3">
								<p className="text-sm text-muted">
									{translate(
										"Start a new game from the beginning? All saves for this game will be permanently lost.",
									)}
								</p>
								<div className="grid grid-cols-2 gap-2">
									<Button
										data-action="cancel game reset"
										className="min-h-0 px-3 py-2 shadow-none"
										cursorIntent={actionCursorIntent}
										disabled={actions.actionDisabled}
										onClick={() => actions.setConfirmingResetFn(false)}
									>
										{translate("Cancel")}
									</Button>
									<DangerButton
										data-action="confirm game reset"
										className="min-h-0 px-3 py-2 shadow-none"
										cursorIntent={actionCursorIntent}
										disabled={actions.actionDisabled}
										onClick={actions.requestHardResetFn}
									>
										{translate("Start over")}
									</DangerButton>
								</div>
							</div>
						) : (
							<Button
								data-action="start over"
								className="w-full gap-2 border-danger/35 bg-danger/10 text-danger shadow-none hover:border-danger/60 hover:bg-danger/15"
								cursorIntent={actionCursorIntent}
								disabled={actions.actionDisabled}
								onClick={() => actions.setConfirmingResetFn(true)}
							>
								<RotateCcw className="size-5" />
								{translate("Start over")}
							</Button>
						)}
					</section>
				</div>

				<div
					className="mt-4 min-h-5 text-center text-sm text-muted"
					data-ui="GameMenuStatus"
				>
					{actions.status}
				</div>
			</motion.div>
			{saveMenu.open ? (
				<GameSaveMenu
					game={game}
					onLoadFn={saveMenu.loadFn}
					onCloseFn={saveMenu.closeFn}
				/>
			) : null}
		</motion.div>
	);
};
