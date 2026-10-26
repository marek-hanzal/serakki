import { GameLanguageProvider } from "~/game-language/ui/GameLanguageProvider";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { match } from "ts-pattern";
import { RotateCcw, TriangleAlert } from "lucide-react";

import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { Status } from "~/ui/ui/Status";
import { LauncherSplashCompletedAtom } from "~/launcher/atom/LauncherSplashCompletedAtom";
import { LauncherScene } from "~/launcher/ui/LauncherScene";
import { useStartupSplashLifecycle } from "~/launcher/ui/useStartupSplashLifecycle";

const readLauncherSplashCompletedFx = Effect.fn("readLauncherSplashCompletedFx")(() =>
	Atom.get(LauncherSplashCompletedAtom),
);
export const Route = createFileRoute("/desktop/")({
	beforeLoad: ({ context }) => {
		if (context.rendererRuntime.runSync(readLauncherSplashCompletedFx())) {
			throw redirect({
				to: "/desktop/main-menu",
			});
		}
	},
	component: createClientOnlyFn(() => (
		<GameLanguageProvider>
			<StartupSplash />
		</GameLanguageProvider>
	)),
});

const StartupSplash = () => {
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
								<p className="max-h-24 overflow-y-auto break-words rounded-lg border border-line bg-canvas p-3 text-xs text-muted">
									{message}
								</p>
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

	return match(lifecycle.view)
		.with(
			{
				kind: "loading",
			},
			() => <main data-ui="StartupLoading" />,
		)
		.with(
			{
				kind: "failure",
			},
			({ message }) => failureFn(message),
		)
		.with(
			{
				kind: "scene",
			},
			({ content }) => {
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
									{match(content)
										.with(
											{
												kind: "loading",
											},
											() => <p>{translate("Preparing Serakki…")}</p>,
										)
										.with(
											{
												kind: "prompt",
											},
											() => (
												<p className="text-xs font-semibold uppercase tracking-[0.24em] text-subtle">
													{translate("Press Esc to continue")}
												</p>
											),
										)
										.with(
											{
												kind: "empty",
											},
											() => null,
										)
										.exhaustive()}
								</div>
							</LauncherScene>
						</div>
					</div>
				);
			},
		)
		.exhaustive();
};
