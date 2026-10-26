import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { GameSaveMenu } from "~/game-menu/ui/GameSaveMenu";
import {
	FolderOpen,
	House,
	LogOut,
	Pause,
	Play,
	RotateCcw,
	Save,
	Settings2,
	WandSparkles,
} from "lucide-react";
import { motion } from "motion/react";

import type { Game } from "~/installed-game/type/Game";
import { useCheatAvailability } from "~/application-settings/ui/useCheatAvailability";
import { Button } from "~/ui/ui/Button";
import { ModalStyle } from "~/ui/constant/ModalStyle";
import { DangerButton } from "~/ui/ui/DangerButton";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import type { useGameMenuActions } from "~/game-menu/ui/useGameMenuActions";
import { useGameMenuDialogController } from "~/game-menu/ui/useGameMenuDialogController";
import { useGameSaveMenuController } from "~/game-menu/ui/useGameSaveMenuController";

const gameMenuBackdropViewTransitionName = "serakki-game-menu-backdrop";
const gameMenuDialogViewTransitionName = "serakki-game-menu-dialog";

const gameMenuTransition = {
	duration: 0.28,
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
			className={`${ModalStyle.backdrop} absolute inset-0 z-[80] grid cursor-default place-items-center overflow-hidden p-[var(--ak-viewport-padding)] text-overlay-foreground`}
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
				className={`${ModalStyle.panel} max-h-full w-full max-w-xl cursor-default overflow-y-auto p-[var(--ak-modal-padding)] outline-none`}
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
				<header className="mb-6 flex items-center gap-3">
					<span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent">
						<Pause className="size-5" />
					</span>
					<h2 className="text-2xl font-semibold">{translate("Game menu")}</h2>
				</header>

				<div className="grid gap-[var(--ak-menu-action-gap)]">
					<PrimaryButton
						data-action="return to game"
						className="min-h-14 w-full justify-start gap-3 px-4 text-left"
						cursorIntent={actionCursorIntent}
						disabled={actions.actionDisabled}
						onClick={() => void actions.closeFn()}
					>
						<Play className="size-5 shrink-0" />
						<span className="min-w-0 flex-1">{translate("Return to game")}</span>
					</PrimaryButton>

					<div className="grid grid-cols-2 gap-3">
						<Button
							data-action="save game"
							className="min-h-12 justify-start gap-3 bg-surface-raised px-4 text-left text-sm shadow-none"
							cursorIntent={actionCursorIntent}
							disabled={actions.actionDisabled}
							onClick={actions.requestSaveFn}
							title={translate("Save · F5")}
						>
							<Save className="size-5 shrink-0 text-accent" />
							<span className="min-w-0 flex-1">{translate("Save")}</span>
						</Button>
						<Button
							data-action="open save slots"
							ref={saveMenu.triggerRef}
							className="min-h-12 justify-start gap-3 bg-surface-raised px-4 text-left text-sm shadow-none"
							cursorIntent={actionCursorIntent}
							disabled={actions.actionDisabled}
							onClick={saveMenu.openFn}
						>
							<FolderOpen className="size-5 shrink-0 text-accent" />
							{translate("Load")}
						</Button>
					</div>

					{actions.requestSettingsFn !== undefined ||
					(cheatAvailability.available && actions.requestCheatsFn !== undefined) ? (
						<div className="flex gap-3">
							{actions.requestSettingsFn === undefined ? null : (
								<Button
									data-action="open settings"
									className="min-h-12 min-w-0 flex-1 justify-start gap-3 px-4 text-left text-sm shadow-none"
									cursorIntent={actionCursorIntent}
									disabled={actions.actionDisabled}
									onClick={actions.requestSettingsFn}
								>
									<Settings2 className="size-5 shrink-0 text-subtle" />
									{translate("Settings")}
								</Button>
							)}
							{cheatAvailability.available &&
							actions.requestCheatsFn !== undefined ? (
								<Button
									data-action="open cheats"
									className="min-h-12 min-w-0 flex-1 justify-start gap-3 px-4 text-left text-sm shadow-none"
									cursorIntent={actionCursorIntent}
									disabled={actions.actionDisabled}
									onClick={actions.requestCheatsFn}
								>
									<WandSparkles className="size-5 shrink-0 text-subtle" />
									{translate("Cheats")}
								</Button>
							) : null}
						</div>
					) : null}

					<div className="flex gap-3 border-t border-line/60 pt-4">
						<Button
							data-action="return to main menu"
							className="min-h-12 min-w-0 flex-1 justify-start gap-3 px-4 text-left text-sm shadow-none"
							cursorIntent={actionCursorIntent}
							disabled={actions.actionDisabled}
							onClick={actions.requestMainMenuFn}
						>
							<House className="size-5 shrink-0 text-subtle" />
							{translate("Main Menu")}
						</Button>
						{actions.requestSaveAndExitFn === undefined ? null : (
							<Button
								data-action="save and exit"
								className="min-h-12 min-w-0 flex-1 justify-start gap-3 px-4 text-left text-sm shadow-none"
								cursorIntent={actionCursorIntent}
								disabled={actions.actionDisabled}
								onClick={actions.requestSaveAndExitFn}
							>
								<LogOut className="size-5 shrink-0 text-subtle" />
								{translate("Save and exit")}
							</Button>
						)}
					</div>

					<section data-ui="GameMenuStartOver">
						{actions.confirmingReset ? (
							<div className="grid gap-3 rounded-xl border border-danger/35 bg-danger/5 p-4">
								<p className="text-sm leading-6 text-muted">
									{translate(
										"Start a new game from the beginning? All saves for this game will be permanently lost.",
									)}
								</p>
								<div className="grid grid-cols-2 gap-3">
									<Button
										data-action="cancel game reset"
										className="min-h-11 px-3 py-2 text-sm shadow-none"
										cursorIntent={actionCursorIntent}
										disabled={actions.actionDisabled}
										onClick={() => actions.setConfirmingResetFn(false)}
									>
										{translate("Cancel")}
									</Button>
									<DangerButton
										data-action="confirm game reset"
										className="min-h-11 px-3 py-2 text-sm shadow-none"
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
								className="min-h-11 w-full justify-start gap-3 border-danger/25 bg-danger/5 px-4 text-left text-sm text-danger shadow-none hover:border-danger/50 hover:bg-danger/10"
								cursorIntent={actionCursorIntent}
								disabled={actions.actionDisabled}
								onClick={() => actions.setConfirmingResetFn(true)}
							>
								<RotateCcw className="size-4 shrink-0" />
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
