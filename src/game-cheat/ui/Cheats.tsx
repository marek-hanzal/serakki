import { Scrollable } from "~/ui/ui/Scrollable";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { match } from "ts-pattern";

import { LinkButton } from "~/ui/ui/LinkButton";
import { ArrowLeft } from "lucide-react";
import type { useCheatsModel } from "~/game-cheat/ui/useCheatsModel";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { readControlCursorSemanticFn } from "~/ui/fn/readControlCursorSemanticFn";

/** Renders the small save-scoped cheat option surface from one authoritative model. */
export const Cheats = ({
	model,
	onBackFn,
}: {
	readonly model: useCheatsModel.View;
	readonly onBackFn: () => void;
}) => {
	const { translate } = useGameTranslation();
	const cursorIntent = model.status.kind === "pending" ? "progress" : undefined;

	const errorMessageFn = (error: unknown) =>
		error instanceof Error ? error.message : String(error);
	return (
		<section
			className="flex h-full min-h-0 flex-col"
			data-ui="Cheats"
		>
			<Scrollable className="min-h-0 flex-1 p-[var(--ak-panel-padding)]">
				<header className="mb-6 grid gap-2">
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
								cursor: readControlCursorSemanticFn({
									disabled: model.blocked,
									intent: cursorIntent,
								}),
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
								cursor: readControlCursorSemanticFn({
									disabled: model.blocked || !model.enabled,
									intent: cursorIntent,
								}),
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
			</Scrollable>
			<footer className="flex h-16 min-w-0 shrink-0 items-center gap-4 border-t border-line px-[var(--ak-panel-padding)] py-3">
				<LinkButton
					data-action="close cheats"
					cursorIntent={cursorIntent}
					className="inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted no-underline hover:bg-accent/10 hover:text-accent hover:no-underline"
					disabled={model.blocked}
					onClick={onBackFn}
				>
					<ArrowLeft className="size-4" />
					{translate("Back")}
				</LinkButton>
				<div
					className="min-h-6 min-w-0 flex-1 text-right text-xs leading-5 [&>p]:truncate"
					data-ui="CheatsStatus"
				>
					{match(model.status)
						.with(
							{
								kind: "pending",
							},
							() => <p className="text-subtle">{translate("Saving…")}</p>,
						)
						.with(
							{
								kind: "error",
							},
							({ error }) => (
								<p className="text-danger">
									{translate("Cheat tools update failed:")}{" "}
									{errorMessageFn(error)}
								</p>
							),
						)
						.with(
							{
								kind: "saved",
							},
							() => <p className="text-subtle">{translate("Saved.")}</p>,
						)
						.with(
							{
								kind: "idle",
							},
							() => null,
						)
						.exhaustive()}
				</div>
			</footer>
		</section>
	);
};
