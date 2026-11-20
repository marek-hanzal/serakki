import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { ArrowRight, Check, LoaderCircle, Play, RotateCcw } from "lucide-react";
import { type PropsWithChildren, type ReactNode } from "react";
import { useMainMenuController } from "~/launcher/ui/useMainMenuController";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { MenuStyle } from "~/primitive/constant/MenuStyle";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";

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
	readonly secondaryActions?: ReactNode;
	readonly renderGameLinkFn: (props: MainMenu.GameLinkProps) => ReactNode;
}

/** Owns the same Continue/New Game rules while each host owns its navigation. */
export const MainMenu = ({
	children,
	secondaryActions,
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
			className="grid w-full gap-5"
			data-ui="MainMenu"
		>
			{controller.gameAvailable ? (
				<>
					{controller.canContinue
						? renderGameLinkFn({
								className: MenuStyle.primaryAction,
								newGame: false,
								primary: true,
								disabled: controller.pending,
								admitFn: controller.playFn,
								children: (
									<>
										<span className="inline-flex items-center gap-3">
											{controller.pending ? (
												<LoaderCircle className="size-5 animate-spin" />
											) : (
												<Play className="size-5 fill-current" />
											)}
											{translate("Continue")}
										</span>
										<ArrowRight className="size-5 transition-transform group-hover:translate-x-1" />
									</>
								),
							})
						: null}
					{!controller.hasSave
						? renderGameLinkFn({
								className: MenuStyle.primaryAction,
								newGame: false,
								primary: true,
								disabled: controller.pending,
								admitFn: controller.playFn,
								children: (
									<>
										<span className="inline-flex items-center gap-3">
											{controller.pending ? (
												<LoaderCircle className="size-5 animate-spin" />
											) : (
												<Play className="size-5 fill-current" />
											)}
											{translate("New Game")}
										</span>
										<ArrowRight className="size-5 transition-transform group-hover:translate-x-1" />
									</>
								),
							})
						: null}
				</>
			) : (
				<PrimaryButton
					data-action="play game"
					className={MenuStyle.primaryAction}
					cursorIntent={catalogPending ? "progress" : "not-allowed"}
					disabled
				>
					{catalogPending ? translate("Preparing Play…") : translate("Play unavailable")}
				</PrimaryButton>
			)}
			<div
				className="grid gap-1 border-t border-line/70 pt-4"
				data-ui="MainMenuSecondaryActions"
			>
				{controller.gameAvailable && controller.hasSave ? (
					<section
						className="h-12"
						data-ui="MainMenuNewGameConfirmation"
					>
						{controller.confirmingNewGame ? (
							<div className="grid h-full grid-cols-2 gap-3">
								{renderGameLinkFn({
									className:
										"h-full min-w-0 gap-2 rounded-lg px-4 py-3 text-base whitespace-nowrap shadow-none",
									newGame: true,
									primary: true,
									disabled: controller.pending,
									admitFn: controller.newGameFn,
									children: (
										<>
											{controller.pending ? (
												<LoaderCircle className="size-5 shrink-0 animate-spin" />
											) : (
												<Check className="size-5 shrink-0" />
											)}
											{translate("Continue")}
										</>
									),
								})}
								<LinkButton
									data-action="cancel new game"
									className={`${MenuStyle.action} h-full justify-center`}
									disabled={controller.pending}
									onClick={controller.cancelNewGameFn}
								>
									{translate("Cancel")}
								</LinkButton>
							</div>
						) : (
							<LinkButton
								data-action="start new game"
								className={MenuStyle.action}
								disabled={controller.pending}
								onClick={controller.confirmNewGameFn}
							>
								<RotateCcw className="size-5" />
								{translate("New Game")}
							</LinkButton>
						)}
					</section>
				) : null}
				{secondaryActions}
			</div>
			{children}
		</nav>
	);
};
