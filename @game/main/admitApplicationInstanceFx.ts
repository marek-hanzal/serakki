import { app, BrowserWindow, dialog } from "electron";
import { Effect } from "effect";
import { z } from "zod";

export namespace admitApplicationInstanceFx {
	export interface Props {
		readonly data: string;
		/** Steam and local play are separate identities; an application without Steam passes false. */
		readonly steam: boolean;
		readonly parallelPreview: boolean;
		/** Shown to a second launch whose data directory or provider differs. */
		readonly refusal: {
			readonly title: string;
			readonly message: string;
		};
		readonly onSecondInstanceFn?: (argv: readonly string[], directory: string) => void;
	}
}

/** A second launch may focus this process only when its data and provider match. */
export const admitApplicationInstanceFx = Effect.fn("admitApplicationInstanceFx")(
	({
		data,
		steam,
		parallelPreview,
		refusal,
		onSecondInstanceFn,
	}: admitApplicationInstanceFx.Props) =>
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
					dialog.showErrorBox(refusal.title, refusal.message);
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
