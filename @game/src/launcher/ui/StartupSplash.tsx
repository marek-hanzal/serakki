import { Scrollable } from "~/primitive/ui/Scrollable";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { RotateCcw, TriangleAlert } from "lucide-react";

import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { Status } from "~/primitive/ui/Status";
import { LauncherScene } from "~/launcher/ui/LauncherScene";
import { useStartupSplashLifecycle } from "~/launcher/ui/useStartupSplashLifecycle";

/** First launcher scene of both desktop applications; each route owns only its skip redirect. */
export const StartupSplash = () => {
	const { translate } = useGameTranslation();
	const lifecycle = useStartupSplashLifecycle();
	const failureFn = (message: string) => (
		<main
			className="grid size-full cursor-default place-items-center bg-canvas p-6 text-foreground"
			data-ui="StartupFailure"
		>
			<div className="w-full max-w-xl">
				<Status
					dataUi="StartupFailurePanel"
					icon={TriangleAlert}
					iconTone="warning"
					size="large"
					title={translate("Serakki couldn't start")}
					description={
						<div className="grid gap-4">
							<p>
								{translate(
									"Something interrupted startup. Try again to finish opening Serakki.",
								)}
							</p>
							{message.trim() === "" ? null : (
								<Scrollable
									as="p"
									className="max-h-24 break-words rounded-lg border border-line bg-canvas p-3 text-xs text-muted"
								>
									{message}
								</Scrollable>
							)}
						</div>
					}
					action={
						<div className="pt-3">
							<PrimaryButton
								data-action="retry startup"
								className="gap-2"
								onClick={lifecycle.retryFn}
							>
								<RotateCcw className="size-4" />
								{translate("Try again")}
							</PrimaryButton>
						</div>
					}
				/>
			</div>
		</main>
	);

	if (lifecycle.view.kind === "failure") return failureFn(lifecycle.view.message);
	const content =
		lifecycle.view.kind === "scene"
			? lifecycle.view.content
			: {
					kind: "loading" as const,
				};
	if (content.kind === "failure") return failureFn(content.message);
	return (
		<div
			className="size-full bg-overlay"
			data-ui="StartupSplashBackdrop"
		>
			<div
				className="size-full"
				data-ui="StartupSplashReveal"
			>
				<LauncherScene
					cursor={content.kind === "loading" ? "wait" : "default"}
					dataUi="StartupSplash"
					onClickFn={lifecycle.skipFn}
				>
					<div
						className="min-h-14 text-center text-sm text-muted"
						data-ui="StartupSplashContent"
					>
						<p>
							{translate(
								content.kind === "loading"
									? "Preparing Serakki…"
									: "Press any key to continue",
							)}
						</p>
					</div>
				</LauncherScene>
			</div>
		</div>
	);
};
