// long-file: 312 lines; one paused-menu dialog: backdrop, motion and every action control bind one useGameMenuActions output and host its overlay panels.
import { Scrollable } from "~/primitive/ui/Scrollable";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { GameSaveMenu } from "~/game-menu/ui/GameSaveMenu";
import {
	Check,
	LoaderCircle,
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
import { useAtomValue } from "@effect/atom-react";
import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { MenuStyle } from "~/primitive/constant/MenuStyle";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import type { useGameMenuActions } from "~/game-menu/ui/useGameMenuActions";
import { useGameMenuDialogController } from "~/game-menu/ui/useGameMenuDialogController";
import { useGameSaveMenuController } from "~/game-menu/ui/useGameSaveMenuController";
import { GameMenuCheats } from "~/game-menu/ui/GameMenuCheats";
import { GameMenuSettings } from "~/game-menu/ui/GameMenuSettings";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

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

	const cheatToolsAvailable = useAtomValue(CheatAvailabilityAtom);
	const controller = useGameMenuDialogController({
		game,
		phase,
		panel: actions.panel,
	});
	const actionCursorIntent = actions.pending ? "wait" : undefined;
	const backdropDisabled = phase === "exiting" || actions.pending;
	const saveMenu = useGameSaveMenuController({
		disabled: actions.actionDisabled,
		loading: actions.activeAction === "load",
		onLoadFn: actions.requestLoadFn,
	});

	return (
		<motion.div
			className={`${MenuStyle.backdrop} absolute inset-0 z-[80] flex cursor-default items-center justify-end overflow-hidden p-[var(--ak-viewport-padding)] text-overlay-foreground`}
			{...readDataUiFn({
				dataUi: "GameMenuBackdrop",
				state: {
					cursor: backdropDisabled ? "default" : "back",
				},
			})}
			data-phase={phase}
			onPointerDown={(event) => {
				if (backdropDisabled || event.target !== event.currentTarget) return;
				event.preventDefault();
				actions.closeFn();
			}}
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
				className={`${MenuStyle.panel} flex max-h-full w-full max-w-lg flex-col cursor-default overflow-hidden outline-none transition-[translate] duration-180 data-[ui-covered=true]:-translate-x-8`}
				{...readDataUiFn({
					dataUi: "GameMenu",
					state: {
						covered: actions.panel !== undefined,
					},
				})}
				hidden={saveMenu.open}
				inert={saveMenu.open || actions.panel !== undefined}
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
				<Scrollable
					className="p-6 transition-opacity duration-180 data-[ui-covered=true]:opacity-30"
					{...readDataUiFn({
						dataUi: "GameMenuActions",
						state: {
							covered: actions.panel !== undefined,
						},
					})}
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
								{actions.activeAction === "save" ? (
									<LoaderCircle className="size-5 shrink-0 animate-spin" />
								) : (
									<Save className="size-5 shrink-0 text-accent" />
								)}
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

						<section
							className="h-12"
							data-ui="GameMenuStartOver"
						>
							{actions.confirmingReset ? (
								<div className="grid h-full grid-cols-2 gap-3">
									<PrimaryButton
										data-action="confirm game reset"
										className="h-full min-w-0 gap-2 rounded-lg px-4 py-3 text-sm whitespace-nowrap shadow-none"
										cursorIntent={actionCursorIntent}
										disabled={actions.actionDisabled}
										onClick={actions.requestHardResetFn}
									>
										{actions.activeAction === "hard-reset" ? (
											<LoaderCircle className="size-4 shrink-0 animate-spin" />
										) : (
											<Check className="size-4 shrink-0" />
										)}
										{translate("Continue")}
									</PrimaryButton>
									<LinkButton
										data-action="cancel game reset"
										className={`${MenuStyle.action} h-full justify-center text-sm`}
										cursorIntent={actionCursorIntent}
										disabled={actions.actionDisabled}
										onClick={() => actions.setConfirmingResetFn(false)}
									>
										{translate("Cancel")}
									</LinkButton>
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

						<div className="flex gap-3">
							<LinkButton
								data-action="open settings"
								ref={controller.settingsTriggerRef}
								className={`${MenuStyle.action} min-w-0 flex-1 text-sm`}
								cursorIntent={actionCursorIntent}
								disabled={actions.actionDisabled}
								onClick={actions.openSettingsFn}
							>
								<Settings2 className="size-5 shrink-0 text-subtle" />
								{translate("Settings")}
							</LinkButton>
							{cheatToolsAvailable ? (
								<LinkButton
									data-action="open cheats"
									ref={controller.cheatsTriggerRef}
									className={`${MenuStyle.action} min-w-0 flex-1 text-sm`}
									cursorIntent={actionCursorIntent}
									disabled={actions.actionDisabled}
									onClick={actions.openCheatsFn}
								>
									<WandSparkles className="size-5 shrink-0 text-subtle" />
									{translate("Cheats")}
								</LinkButton>
							) : null}
						</div>

						<div className="flex gap-3 border-t border-line/60 pt-4">
							<LinkButton
								data-action="return to main menu"
								className={`${MenuStyle.action} min-w-0 flex-1 text-sm`}
								cursorIntent={actionCursorIntent}
								disabled={actions.actionDisabled}
								onClick={actions.requestMainMenuFn}
							>
								{actions.activeAction === "main-menu" ? (
									<LoaderCircle className="size-5 shrink-0 animate-spin" />
								) : (
									<House className="size-5 shrink-0 text-subtle" />
								)}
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
									{actions.activeAction === "save-and-exit" ? (
										<LoaderCircle className="size-5 shrink-0 animate-spin" />
									) : (
										<LogOut className="size-5 shrink-0 text-subtle" />
									)}
									{translate("Save and exit")}
								</LinkButton>
							)}
						</div>
					</div>

					<div
						className="mt-4 min-h-5 px-4 text-right text-sm text-muted"
						data-ui="GameMenuStatus"
					>
						{actions.status}
					</div>
				</Scrollable>
			</motion.div>
			{saveMenu.open ? (
				<GameSaveMenu
					game={game}
					status={actions.status}
					onLoadFn={saveMenu.loadFn}
					disabled={actions.actionDisabled}
					loadingSlot={saveMenu.loadingSlot}
					onCloseFn={saveMenu.closeFn}
				/>
			) : null}
			{actions.panel === "settings" ? (
				<GameMenuSettings onCloseFn={actions.closePanelFn} />
			) : null}
			{actions.panel === "cheats" ? (
				<GameMenuCheats
					game={game}
					onCloseFn={actions.closePanelFn}
				/>
			) : null}
		</motion.div>
	);
};
