import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { type PropsWithChildren, type ReactNode } from "react";
import { useMainMenuController } from "~/launcher/ui/useMainMenuController";
import { Button } from "~/ui/ui/Button";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";

export namespace MainMenu {
	export interface GameLinkProps {
		readonly children: ReactNode;
		readonly className: string;
		readonly newGame: boolean;
		readonly primary: boolean;
		readonly disabled: boolean;
		readonly admitFn: () => boolean;
	}
}

interface MainMenuProps extends useMainMenuController.Props, PropsWithChildren {
	readonly catalogPending: boolean;
	readonly renderGameLinkFn: (props: MainMenu.GameLinkProps) => ReactNode;
}

/** Owns the same Continue/New Game rules while each host owns its navigation. */
export const MainMenu = ({
	children,
	packageId,
	catalogPending,
	saves,
	renderGameLinkFn,
}: MainMenuProps) => {
	const { translate } = useGameTranslation();

	const controller = useMainMenuController({
		packageId,
		saves,
	});
	return (
		<nav
			className="grid w-full gap-[var(--ak-menu-action-gap)] has-[.main-menu-continue]:mx-auto has-[.main-menu-continue]:max-w-84 [&_button]:border-line/30 [&_a]:border-line/30"
			data-ui="MainMenu"
		>
			{controller.gameAvailable ? (
				<>
					{controller.canContinue
						? renderGameLinkFn({
								className:
									"main-menu-continue -ml-[5%] min-h-[calc(var(--ak-control-min-height)*1.25)] w-[110%] rounded-xl text-[length:calc(var(--ak-control-font-size)*1.25)]",
								newGame: false,
								primary: true,
								disabled: controller.pending,
								admitFn: controller.playFn,
								children: (
									<>
										{translate("Continue")}{" "}
										<ArrowRight className="ml-2.5 size-[1.5625rem]" />
									</>
								),
							})
						: null}
					{controller.hasSave ? (
						<section data-ui="MainMenuNewGameConfirmation">
							{controller.confirmingNewGame ? (
								renderGameLinkFn({
									className: "main-menu-tinted-action w-full rounded-xl",
									newGame: true,
									primary: false,
									disabled: controller.pending,
									admitFn: controller.newGameFn,
									children: translate("New Game"),
								})
							) : (
								<Button
									data-action="start new game"
									className="main-menu-tinted-action w-full rounded-xl"
									disabled={controller.pending}
									onClick={controller.confirmNewGameFn}
								>
									{translate("New Game")}
								</Button>
							)}
							<AnimatePresence initial={false}>
								{controller.confirmingNewGame && (
									<motion.div
										key="cancel"
										initial={{
											height: 0,
											opacity: 0,
										}}
										animate={{
											height: "auto",
											opacity: 1,
										}}
										exit={{
											height: 0,
											opacity: 0,
										}}
										transition={{
											duration: 0.18,
											ease: "easeOut",
										}}
										className="overflow-hidden"
									>
										<div className="pt-3">
											<Button
												data-action="cancel new game"
												className="main-menu-tinted-action w-full rounded-xl"
												disabled={controller.pending}
												onClick={controller.cancelNewGameFn}
											>
												{translate("Cancel")}
											</Button>
										</div>
									</motion.div>
								)}
							</AnimatePresence>
						</section>
					) : (
						renderGameLinkFn({
							className: "rounded-xl",
							newGame: false,
							primary: true,
							disabled: controller.pending,
							admitFn: controller.playFn,
							children: translate("New Game"),
						})
					)}
				</>
			) : (
				<PrimaryButton
					data-action="play game"
					className="rounded-xl"
					cursorIntent={catalogPending ? "progress" : "not-allowed"}
					disabled
				>
					{catalogPending ? translate("Preparing Play…") : translate("Play unavailable")}
				</PrimaryButton>
			)}
			{children}
		</nav>
	);
};
