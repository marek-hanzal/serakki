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
import { LinkButton } from "~/ui/ui/LinkButton";
import { MenuStyle } from "~/ui/constant/MenuStyle";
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
			className={`${MenuStyle.backdrop} absolute inset-0 z-[80] flex cursor-default items-center justify-end overflow-hidden p-[var(--ak-viewport-padding)] text-overlay-foreground`}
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
				className={`${MenuStyle.panel} max-h-full w-full max-w-lg cursor-default overflow-y-auto overscroll-y-contain p-6 outline-none`}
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
						className={MenuStyle.primaryAction}
						cursorIntent={actionCursorIntent}
						disabled={actions.actionDisabled}
						onClick={() => void actions.closeFn()}
					>
						<Play className="size-5 shrink-0 fill-current" />
						<span className="min-w-0 flex-1 text-left">
							{translate("Return to game")}
						</span>
					</PrimaryButton>

					<div className="grid grid-cols-2 gap-3">
						<LinkButton
							data-action="save game"
							className={`${MenuStyle.action} text-sm`}
							cursorIntent={actionCursorIntent}
							disabled={actions.actionDisabled}
							onClick={actions.requestSaveFn}
							title={translate("Save · F5")}
						>
							<Save className="size-5 shrink-0 text-accent" />
							<span className="min-w-0 flex-1">{translate("Save")}</span>
						</LinkButton>
						<LinkButton
							data-action="open save slots"
							ref={saveMenu.triggerRef}
							className={`${MenuStyle.action} text-sm`}
							cursorIntent={actionCursorIntent}
							disabled={actions.actionDisabled}
							onClick={saveMenu.openFn}
						>
							<FolderOpen className="size-5 shrink-0 text-accent" />
							{translate("Load")}
						</LinkButton>
					</div>

					{actions.requestSettingsFn !== undefined ||
					(cheatAvailability.available && actions.requestCheatsFn !== undefined) ? (
						<div className="flex gap-3">
							{actions.requestSettingsFn === undefined ? null : (
								<LinkButton
									data-action="open settings"
									className={`${MenuStyle.action} min-w-0 flex-1 text-sm`}
									cursorIntent={actionCursorIntent}
									disabled={actions.actionDisabled}
									onClick={actions.requestSettingsFn}
								>
									<Settings2 className="size-5 shrink-0 text-subtle" />
									{translate("Settings")}
								</LinkButton>
							)}
							{cheatAvailability.available &&
							actions.requestCheatsFn !== undefined ? (
								<LinkButton
									data-action="open cheats"
									className={`${MenuStyle.action} min-w-0 flex-1 text-sm`}
									cursorIntent={actionCursorIntent}
									disabled={actions.actionDisabled}
									onClick={actions.requestCheatsFn}
								>
									<WandSparkles className="size-5 shrink-0 text-subtle" />
									{translate("Cheats")}
								</LinkButton>
							) : null}
						</div>
					) : null}

					<div className="flex gap-3 border-t border-line/60 pt-4">
						<LinkButton
							data-action="return to main menu"
							className={`${MenuStyle.action} min-w-0 flex-1 text-sm`}
							cursorIntent={actionCursorIntent}
							disabled={actions.actionDisabled}
							onClick={actions.requestMainMenuFn}
						>
							<House className="size-5 shrink-0 text-subtle" />
							{translate("Main Menu")}
						</LinkButton>
						{actions.requestSaveAndExitFn === undefined ? null : (
							<LinkButton
								data-action="save and exit"
								className={`${MenuStyle.action} min-w-0 flex-1 text-sm`}
								cursorIntent={actionCursorIntent}
								disabled={actions.actionDisabled}
								onClick={actions.requestSaveAndExitFn}
							>
								<LogOut className="size-5 shrink-0 text-subtle" />
								{translate("Save and exit")}
							</LinkButton>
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
									<LinkButton
										data-action="cancel game reset"
										className={`${MenuStyle.action} justify-center text-sm`}
										cursorIntent={actionCursorIntent}
										disabled={actions.actionDisabled}
										onClick={() => actions.setConfirmingResetFn(false)}
									>
										{translate("Cancel")}
									</LinkButton>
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
							<LinkButton
								data-action="start over"
								className={`${MenuStyle.action} text-sm text-danger hover:bg-danger/10 hover:text-danger`}
								cursorIntent={actionCursorIntent}
								disabled={actions.actionDisabled}
								onClick={() => actions.setConfirmingResetFn(true)}
							>
								<RotateCcw className="size-4 shrink-0" />
								{translate("Start over")}
							</LinkButton>
						)}
					</section>
				</div>

				<div
					className="mt-4 min-h-5 px-4 text-sm text-muted"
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
