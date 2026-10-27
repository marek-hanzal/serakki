import { MenuStyle } from "~/ui/constant/MenuStyle";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { match } from "ts-pattern";

import { LinkButton } from "~/ui/ui/LinkButton";
import { ArrowLeft } from "lucide-react";
import type { useCheatsModel } from "~/game-cheat/ui/useCheatsModel";
import type { updateGameCheatsAtom } from "~/game-cheat/atom/updateGameCheatsAtom";
import { RouteBackdrop } from "~/application-shell/ui/RouteBackdrop";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

const actionLabelFn = (action: updateGameCheatsAtom.Command["action"]) => {
	if (action === "speed-up-gameplay") return "Speed up";
	if (action === "cheat-mode") return "Cheat mode";
	return "Navigation";
};

/** Renders the small save-scoped cheat option surface from one authoritative model. */
export const Cheats = ({
	model,
	onBackFn,
}: {
	readonly model: useCheatsModel.Model;
	readonly onBackFn: () => void;
}) => {
	const { translate } = useGameTranslation();

	const errorMessageFn = (error: unknown) =>
		error instanceof Error ? error.message : String(error);
	return (
		<main
			className="relative grid size-full min-h-0 min-w-0 items-center justify-items-end overflow-hidden bg-[var(--ak-game-shell-background)] p-[var(--ak-viewport-padding)] text-foreground"
			data-ui="CheatsPage"
		>
			<RouteBackdrop
				className="game-scene__backdrop pointer-events-none absolute inset-0 z-0"
				dataUi="GameSceneBackdrop"
			/>
			<section
				className={`${MenuStyle.panel} relative z-10 grid max-h-full w-[32rem] max-w-full gap-6 overflow-y-auto overscroll-y-contain p-6`}
				data-ui="Cheats"
			>
				<header className="grid gap-2">
					<h1 className="text-xl font-semibold">{translate("Cheats")}</h1>
					<p className="text-sm leading-6 text-muted">
						{translate("These options belong only to this saved game.")}
					</p>
				</header>

				<div className="ak-list grid gap-2">
					<label
						className="ak-list-row ak-list-row-interactive flex cursor-pointer items-center justify-between gap-4 px-4 py-3 data-[ui-pending=true]:cursor-progress"
						{...readDataUiFn({
							dataUi: "CheatsEnabledForGame",
							state: {
								pending: model.blocked,
							},
						})}
					>
						<span className="grid gap-1">
							<span className="text-sm font-semibold">
								{translate("Enable cheats for this game")}
							</span>
							<span className="text-sm leading-5 text-muted">
								{translate(
									"Permanently marks this save as having used cheats once enabled.",
								)}
							</span>
						</span>
						<input
							type="checkbox"
							checked={model.enabled}
							className="size-5 shrink-0 accent-accent"
							disabled={model.blocked}
							onChange={(event) => model.setEnabledFn(event.currentTarget.checked)}
						/>
					</label>

					<label
						className="ak-list-row ak-list-row-interactive flex cursor-pointer items-center justify-between gap-4 px-4 py-3 data-[ui-enabled=false]:cursor-default data-[ui-enabled=false]:opacity-60 data-[ui-pending=true]:cursor-progress"
						{...readDataUiFn({
							dataUi: "CheatsSpeedUpGameplay",
							state: {
								enabled: model.enabled,
								pending: model.blocked,
							},
						})}
					>
						<span className="grid gap-1">
							<span className="text-sm font-semibold">{translate("Speed up")}</span>
							<span className="text-sm leading-5 text-muted">
								{translate(
									"Speeds up gameplay while preserving normal requirements, placement, units and lifecycle rules.",
								)}
							</span>
						</span>
						<input
							type="checkbox"
							checked={model.speedUpGameplay}
							className="size-5 shrink-0 accent-accent"
							disabled={model.blocked || !model.enabled}
							onChange={(event) =>
								model.setSpeedUpGameplayFn(event.currentTarget.checked)
							}
						/>
					</label>
				</div>

				<div
					className="min-h-5 text-center text-sm"
					data-ui="CheatsStatus"
				>
					{match(model.status)
						.with(
							{
								kind: "pending",
								action: "exit",
							},
							() => null,
						)
						.with(
							{
								kind: "pending",
							},
							({ action }) => (
								<p className="text-accent">
									{translate(`Saving ${actionLabelFn(action)}…`)}
								</p>
							),
						)
						.with(
							{
								kind: "error",
								action: "exit",
							},
							({ error }) => (
								<p className="text-danger">
									{translate("Navigation failed:")} {errorMessageFn(error)}
								</p>
							),
						)
						.with(
							{
								kind: "error",
							},
							({ action, error }) => (
								<p className="text-danger">
									{translate(`${actionLabelFn(action)} update failed:`)}{" "}
									{errorMessageFn(error)}
								</p>
							),
						)
						.with(
							{
								kind: "saved",
							},
							({ action }) => (
								<p className="text-muted">
									{translate(`${actionLabelFn(action)} saved.`)}
								</p>
							),
						)
						.with(
							{
								kind: "idle",
							},
							() => null,
						)
						.exhaustive()}
				</div>

				<LinkButton
					data-action="return to game"
					className={MenuStyle.action}
					disabled={model.blocked}
					onClick={onBackFn}
				>
					<ArrowLeft className="size-4" />
					{translate("Back to game")}
				</LinkButton>
			</section>
		</main>
	);
};
