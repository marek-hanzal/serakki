import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { match } from "ts-pattern";
import { useSettingsHardResetController } from "~/application-settings/ui/useSettingsHardResetController";
import { DangerButton } from "~/ui/ui/DangerButton";

export const SettingsHardReset = () => {
	const { translate } = useGameTranslation();

	const { armed, pending, disabled, error, requestResetFn } = useSettingsHardResetController();
	return (
		<div
			data-ui="SettingsHardReset"
			className="ak-list-row flex items-center justify-between gap-4 px-4 py-3"
		>
			<span className="grid gap-1">
				<span className="text-sm font-semibold text-foreground">
					{translate("Hard reset")}
				</span>
				<span className="text-sm leading-5 text-muted">
					{translate(
						"Permanently delete all Serakki data: saves, Studio projects, Games, settings, and logs. The app will restart clean.",
					)}
				</span>
				{error === undefined ? null : (
					<span className="text-sm text-danger">
						{translate("Reset failed:")} {error}
					</span>
				)}
			</span>
			<DangerButton
				data-action={armed ? "confirm hard reset" : "hard reset"}
				className="shrink-0"
				disabled={pending || disabled}
				cursorIntent={pending ? "progress" : undefined}
				onClick={requestResetFn}
			>
				{match({
					pending,
					armed,
				})
					.with(
						{
							pending: true,
						},
						() => translate("Resetting…"),
					)
					.with(
						{
							armed: true,
						},
						() => translate("Really?"),
					)
					.otherwise(() => translate("Hard reset"))}
			</DangerButton>
		</div>
	);
};
