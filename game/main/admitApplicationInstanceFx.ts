import { app, BrowserWindow, dialog } from "electron";
import { Effect } from "effect";
import { z } from "zod";

/** A second launch may focus this process only when its data and provider match. */
export const admitApplicationInstanceFx = Effect.fn("admitApplicationInstanceFx")(
	(
		data: string,
		steam: boolean,
		parallelPreview: boolean,
		onSecondInstanceFn?: (argv: readonly string[], directory: string) => void,
	) =>
		Effect.sync(() => {
			if (parallelPreview) return true;
			if (
				!app.requestSingleInstanceLock({
					data,
					steam,
					argv: process.argv.slice(1),
					directory: process.cwd(),
				})
			)
				return false;
			app.on("second-instance", (_event, _argv, _directory, candidate) => {
				const launch = z
					.object({
						data: z.string(),
						steam: z.boolean(),
						argv: z.array(z.string()),
						directory: z.string().min(1),
					})
					.strict()
					.safeParse(candidate);
				if (!launch.success || launch.data.data !== data || launch.data.steam !== steam) {
					dialog.showErrorBox(
						"Serakki is already running",
						"Close the running Serakki application before opening a different data directory or switching between Steam and local play.",
					);
					return;
				}
				// Electron may reorder its second-instance argv; forward the original caller payload.
				onSecondInstanceFn?.(launch.data.argv, launch.data.directory);
				const window = BrowserWindow.getAllWindows()[0];
				if (!window) return;
				if (window.isMinimized()) window.restore();
				window.focus();
			});
			return true;
		}),
);
