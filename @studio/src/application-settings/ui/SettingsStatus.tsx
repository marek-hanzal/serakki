import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { match, P } from "ts-pattern";
import { useModelContext } from "~studio/application-settings/ui/useModelContext";
const errorMessageFn = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Presents the canonical settings command settlement in either host frame. */
export const SettingsStatus = () => {
	const { translate } = useGameTranslation();

	const { status } = useModelContext();
	return (
		<div
			className="min-h-6 min-w-0 text-right text-xs leading-5 [&>p]:truncate"
			data-ui="SettingsStatus"
		>
			{match(status)
				.with(
					{
						kind: "pending",
						action: "window-mode",
					},
					() => <p className="text-accent">{translate("Applying window mode…")}</p>,
				)
				.with(
					{
						kind: "navigation-error",
					},
					({ error }) => (
						<p className="text-danger">
							{translate("Navigation failed:")} {errorMessageFn(error)}
						</p>
					),
				)
				.with(
					{
						kind: "pending",
						action: P.union(
							"graphics",
							"simple-mode",
							"cheat-tools",
							"game-language",
							"tutorial",
						),
					},
					() => null,
				)
				.with(
					{
						kind: "pending",
						action: "exit",
					},
					() => null,
				)
				.with(
					{
						kind: "save-error",
					},
					({ error, label }) => (
						<p className="text-danger">
							{translate(`${label} update failed:`)} {errorMessageFn(error)}
						</p>
					),
				)
				.with(
					{
						kind: "saved",
					},
					({ label }) => <p className="text-subtle">{translate(`${label} saved.`)}</p>,
				)
				.with(
					{
						kind: "idle",
					},
					() => null,
				)
				.exhaustive()}
		</div>
	);
};
