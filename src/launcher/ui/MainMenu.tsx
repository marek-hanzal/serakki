import { AnimatePresence, motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { useState, type PropsWithChildren, type ReactNode } from "react";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { Button, PrimaryButton } from "~/ui/ui/Button";

export namespace MainMenu {
	export interface GameLinkProps {
		readonly children: ReactNode;
		readonly className: string;
		readonly newGame: boolean;
		readonly primary: boolean;
	}
}

interface MainMenuProps extends PropsWithChildren {
	readonly gameAvailable: boolean;
	readonly catalogPending: boolean;
	readonly saves: ReadonlyArray<GameSaveStorage.Slot>;
	readonly renderGameLinkFn: (props: MainMenu.GameLinkProps) => ReactNode;
}

/** Owns the same Continue/New Game rules while each host owns its navigation. */
export const MainMenu = ({
	children,
	gameAvailable,
	catalogPending,
	saves,
	renderGameLinkFn,
}: MainMenuProps) => {
	const [confirmingNewGame, setConfirmingNewGameFn] = useState(false);
	const hasSave = saves.some((save) => save.savedAt !== null);
	const canContinue = saves.some((save) => save.slot === "current" && save.savedAt !== null);
	return (
		<nav
			className="grid w-full gap-4 has-[.main-menu-continue]:mx-auto has-[.main-menu-continue]:max-w-84 [&_button]:border-line/30 [&_a]:border-line/30"
			data-ui="MainMenu"
		>
			{gameAvailable ? (
				<>
					{canContinue
						? renderGameLinkFn({
								className:
									"main-menu-continue -ml-[5%] min-h-[calc(var(--ak-control-min-height)*1.25)] w-[110%] rounded-xl text-[length:calc(var(--ak-control-font-size)*1.25)]",
								newGame: false,
								primary: true,
								children: (
									<>
										Continue <ArrowRight className="ml-2.5 size-[1.5625rem]" />
									</>
								),
							})
						: null}
					{hasSave ? (
						<section data-ui="MainMenuNewGameConfirmation">
							{confirmingNewGame ? (
								renderGameLinkFn({
									className: "main-menu-tinted-action w-full rounded-xl",
									newGame: true,
									primary: false,
									children: "New Game",
								})
							) : (
								<Button
									data-action="start new game"
									className="main-menu-tinted-action w-full rounded-xl"
									onClick={() => setConfirmingNewGameFn(true)}
								>
									New Game
								</Button>
							)}
							<AnimatePresence initial={false}>
								{confirmingNewGame && (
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
												onClick={() => setConfirmingNewGameFn(false)}
											>
												Cancel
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
							children: "New Game",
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
					{catalogPending ? "Preparing Play…" : "Play unavailable"}
				</PrimaryButton>
			)}
			{children}
		</nav>
	);
};
