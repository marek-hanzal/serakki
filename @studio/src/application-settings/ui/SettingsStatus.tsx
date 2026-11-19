import { match } from "ts-pattern";
import { useModelContext } from "~studio/application-settings/ui/useModelContext";
const errorMessageFn = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Presents the canonical settings command settlement in either host frame. */
export const SettingsStatus = () => {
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
					() => <p className="text-accent">Applying window mode…</p>,
				)
				.with(
					{
						kind: "navigation-error",
					},
					({ error }) => (
						<p className="text-danger">Navigation failed: {errorMessageFn(error)}</p>
					),
				)
				.with(
					{
						kind: "pending",
						action: "graphics",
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
							{`${label} update failed:`} {errorMessageFn(error)}
						</p>
					),
				)
				.with(
					{
						kind: "saved",
					},
					({ label }) => <p className="text-subtle">{`${label} saved.`}</p>,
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
