import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import {
	ArrowRight,
	Check,
	Info,
	Library,
	LoaderCircle,
	LogOut,
	Play,
	RotateCcw,
	Settings2,
} from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { match } from "ts-pattern";
import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";
import { useGames } from "~/game-selector/ui/useGames";
import { MainMenuStatus } from "~/launcher/ui/MainMenuStatus";
import { useMainMenuController } from "~/launcher/ui/useMainMenuController";
import { useMainMenuNavigationController } from "~/launcher/ui/useMainMenuNavigationController";
import { MenuStyle } from "~/primitive/constant/MenuStyle";
import { hasModifierKeyFn } from "~/primitive/fn/hasModifierKeyFn";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";

const pageLinks = [
	{
		action: "open my games",
		to: "/games",
		icon: Library,
		label: "My Games",
		preload: "render",
		gameOnly: true,
	},
	{
		action: "open settings",
		to: "/settings",
		icon: Settings2,
		label: "Settings",
		preload: "intent",
		gameOnly: false,
	},
	{
		action: "open about",
		to: "/about",
		icon: Info,
		label: "About",
		preload: "intent",
		gameOnly: false,
	},
] as const;

/** Owns the launcher menu: Continue/New Game consent, page links and Exit over one navigation admission. */
export const MainMenu = ({ packageId: defaultPackageId, saves }: useMainMenuController.Props) => {
	const { translate } = useGameTranslation();
	const { state: catalogState } = useGames();
	const packageId =
		defaultPackageId !== null &&
		match(catalogState)
			.with(
				{
					type: "ready",
				},
				({ games }) => games.some((directory) => directory.packageId === defaultPackageId),
			)
			.otherwise(() => false)
			? defaultPackageId
			: null;
	const navigation = useMainMenuNavigationController({
		packageId,
		saves,
	});
	const controller = useMainMenuController({
		packageId,
		saves,
	});

	const gameLinkFn = ({
		children,
		className,
		newGame,
		admitFn,
	}: {
		readonly children: ReactNode;
		readonly className: string;
		readonly newGame: boolean;
		readonly admitFn: () => boolean;
	}) =>
		packageId === null ? null : (
			<PrimaryButtonLink
				data-action={newGame ? "start new game" : "continue game"}
				to="/enter-game/$packageId"
				params={{
					packageId,
				}}
				search={
					newGame
						? {
								newGame: true,
							}
						: {}
				}
				preload={false}
				disabled={controller.pending || navigation.blocked}
				onClick={(event) => {
					// Modified clicks do not enter the Router's navigation command.
					if (event.button !== 0 || hasModifierKeyFn(event)) return;
					if (!event.defaultPrevented && (!navigation.canNavigateFn() || !admitFn()))
						event.preventDefault();
				}}
				className={className}
			>
				{children}
			</PrimaryButtonLink>
		);
	const admitPageFn = (event: MouseEvent) => {
		if (!navigation.canNavigateFn()) event.preventDefault();
	};

	return (
		<nav
			className="grid w-full gap-5"
			data-ui="MainMenu"
		>
			{controller.gameAvailable ? null : (
				<PrimaryButton
					data-action="play game"
					className={MenuStyle.primaryAction}
					cursorIntent={catalogState.type === "loading" ? "progress" : "not-allowed"}
					disabled
				>
					{catalogState.type === "loading"
						? translate("Preparing Play…")
						: translate("Play unavailable")}
				</PrimaryButton>
			)}
			{controller.gameAvailable && (controller.canContinue || !controller.hasSave)
				? gameLinkFn({
						className: MenuStyle.primaryAction,
						newGame: false,
						admitFn: controller.playFn,
						children: (
							<>
								<span className="inline-flex items-center gap-3">
									{controller.pending ? (
										<LoaderCircle className="size-5 animate-spin" />
									) : (
										<Play className="size-5 fill-current" />
									)}
									{translate(controller.canContinue ? "Continue" : "New Game")}
								</span>
								<ArrowRight className="size-5 transition-transform group-hover:translate-x-1" />
							</>
						),
					})
				: null}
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
								{gameLinkFn({
									className:
										"h-full min-w-0 gap-2 rounded-lg px-4 py-3 text-base whitespace-nowrap shadow-none",
									newGame: true,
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
				{pageLinks.map(({ action, to, icon: Icon, label, preload, gameOnly }) =>
					gameOnly && SerakkiBuild.mode !== "game" ? null : (
						<LinkButtonLink
							key={action}
							data-action={action}
							disabled={navigation.blocked}
							onClick={admitPageFn}
							to={to}
							preload={preload}
							className={MenuStyle.action}
						>
							<Icon className="size-5" />
							{translate(label)}
						</LinkButtonLink>
					),
				)}
				{navigation.canExit ? (
					<LinkButton
						data-action="exit serakki"
						className={MenuStyle.action}
						cursorIntent={
							navigation.exitState.kind === "pending" ? "progress" : undefined
						}
						disabled={navigation.blocked}
						onClick={navigation.requestExitFn}
					>
						<LogOut className="size-5" />
						{translate("Exit")}
					</LinkButton>
				) : null}
			</div>
			<MainMenuStatus navigation={navigation} />
		</nav>
	);
};
