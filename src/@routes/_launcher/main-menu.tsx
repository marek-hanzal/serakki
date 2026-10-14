import { Tx } from "~/translation/ui/Tx";
import { match } from "ts-pattern";
import { useAtom, useAtomValue } from "@effect/atom-react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { useGames } from "~/game-selector/ui/useGames";
import { Button, ButtonLink, PrimaryButton, PrimaryButtonLink } from "~/ui/ui/Button";
import { LauncherStartupAtom } from "~/launcher/atom/LauncherStartupAtom";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { MainMenuExitCommandAtom } from "~/launcher/atom/MainMenuExitCommandAtom";
import { LauncherPageLayout } from "~/launcher/ui/LauncherPageLayout";
import { DiagnosticsFilesAvailabilityAtom } from "~/application-diagnostics/atom/DiagnosticsFilesAvailabilityAtom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { ExportDiagnosticsAtom } from "~/application-diagnostics/atom/ExportDiagnosticsAtom";

export const Route = createFileRoute("/_launcher/main-menu")({
	staleTime: 0,
	loader: ({ context, abortController }) =>
		context.rendererRuntime.runPromise(
			Effect.gen(function* () {
				const { defaultPackageId: packageId } = yield* Atom.getResult(LauncherStartupAtom, {
					suspendOnWaiting: true,
				});
				const storage = yield* GameSaveStorage;
				const saves =
					packageId === null
						? []
						: yield* storage.listFx({
								packageId,
							});
				return {
					packageId,
					saves,
				};
			}),
			{
				signal: abortController.signal,
			},
		),
	component: () => {
		const navigateFn = useNavigate();
		const lifecycle = useAtomValue(RendererLifecycleOwnerAtom);
		const canExit = lifecycle?.requestCloseFx !== undefined;
		const diagnosticsFiles = useAtomValue(DiagnosticsFilesAvailabilityAtom);
		const canExportDiagnostics =
			AsyncResult.isSuccess(diagnosticsFiles) && diagnosticsFiles.value.canExport;
		const { packageId, saves } = Route.useLoaderData();
		const hasSave = saves.some((save) => save.savedAt !== null);
		const canContinue = saves.some((save) => save.slot === "current" && save.savedAt !== null);
		const [confirmingNewGame, setConfirmingNewGameFn] = useState(false);
		const { state: catalogState } = useGames();
		const [exitState, requestExitFn] = useAtom(MainMenuExitCommandAtom);
		const [diagnosticsExportState, exportDiagnosticsFn] = useAtom(ExportDiagnosticsAtom);
		const exitPending = exitState.kind === "pending";
		const diagnosticsExportPending = diagnosticsExportState.kind === "pending";
		const defaultPackageAvailable =
			packageId !== null &&
			catalogState.type === "ready" &&
			catalogState.games.some((directory) => directory.packageId === packageId);
		const playUnavailable = catalogState.type !== "loading";

		useEffect(() => {
			const onKeyDownFn = (event: KeyboardEvent) => {
				if (event.defaultPrevented || event.repeat || event.isComposing) return;
				if (event.altKey || event.ctrlKey || event.metaKey) return;
				if (
					event.target instanceof HTMLElement &&
					(event.target.isContentEditable ||
						event.target.closest("input, textarea, select") !== null)
				)
					return;

				match(event.key)
					.with("c", () => {
						if (packageId === null || !defaultPackageAvailable || !canContinue) return;
						event.preventDefault();
						void navigateFn({
							to: "/action/load-game/$packageId",
							params: {
								packageId,
							},
						});
					})
					.with("g", () => {
						event.preventDefault();
						void navigateFn({
							to: "/games",
						});
					})
					.with("s", () => {
						event.preventDefault();
						void navigateFn({
							to: "/settings",
						});
					})
					.with("a", () => {
						event.preventDefault();
						void navigateFn({
							to: "/about",
						});
					})
					.with("e", () => {
						if (!canExit || exitPending) return;
						event.preventDefault();
						requestExitFn(undefined);
					})
					.otherwise(() => undefined);
			};
			window.addEventListener("keydown", onKeyDownFn);
			return () => window.removeEventListener("keydown", onKeyDownFn);
		}, [
			canExit,
			canContinue,
			defaultPackageAvailable,
			packageId,
			exitPending,
			navigateFn,
			requestExitFn,
		]);
		if (diagnosticsExportState.kind === "fatal") throw diagnosticsExportState.cause;

		return (
			<LauncherPageLayout
				page="main-menu"
				foregroundOverlay={
					<div
						data-ui="MainMenuCommunityLinks"
						className="pointer-events-auto absolute bottom-6 right-6 flex items-center gap-3"
					>
						<a
							href="https://www.youtube.com/@Serakki-Game"
							target="_blank"
							rel="noreferrer"
							className="flex size-12 items-center justify-center text-accent transition-transform duration-200 ease-out hover:scale-110"
						>
							<svg
								viewBox="0 0 24 24"
								className="size-10"
								fill="currentColor"
							>
								<path
									fillRule="evenodd"
									d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2C0 8.1 0 12 0 12s0 3.9.5 5.8a3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1c.5-1.9.5-5.8.5-5.8s0-3.9-.5-5.8ZM9.6 15.6V8.4l6.3 3.6-6.3 3.6Z"
								/>
							</svg>
						</a>

						<a
							href="https://discord.gg/XtjRQgbdrK"
							target="_blank"
							rel="noreferrer"
							className="flex size-12 items-center justify-center text-accent transition-transform duration-200 ease-out hover:scale-110"
						>
							<svg
								viewBox="0 0 24 24"
								className="size-10"
								fill="currentColor"
							>
								<path d="M20.32 4.37a19.8 19.8 0 0 0-4.89-1.52l-.6 1.23a18.3 18.3 0 0 0-5.66 0l-.6-1.23a19.8 19.8 0 0 0-4.89 1.52C.59 8.96-.25 13.44.17 17.85a19.9 19.9 0 0 0 6 3.03l1.23-2a12.9 12.9 0 0 1-1.93-.93l.47-.37a14.2 14.2 0 0 0 12.12 0l.47.37c-.62.36-1.27.67-1.93.93l1.23 2a19.9 19.9 0 0 0 6-3.03c.49-5.11-.84-9.55-3.51-13.48ZM8.02 15.13c-1.18 0-2.15-1.08-2.15-2.41s.95-2.42 2.15-2.42c1.2 0 2.17 1.09 2.15 2.42 0 1.33-.95 2.41-2.15 2.41Zm7.96 0c-1.18 0-2.15-1.08-2.15-2.41s.95-2.42 2.15-2.42c1.2 0 2.17 1.09 2.15 2.42 0 1.33-.95 2.41-2.15 2.41Z" />
							</svg>
						</a>
					</div>
				}
			>
				<nav
					className="grid w-full gap-4 [&_button]:border-line/30 [&_a]:border-line/30"
					data-ui="MainMenu"
				>
					{defaultPackageAvailable && packageId !== null ? (
						<>
							{canContinue && (
								<PrimaryButtonLink
									to="/action/load-game/$packageId"
									preload={false}
									params={{
										packageId,
									}}
									className="main-menu-continue rounded-xl"
								>
									Continue <ArrowRight className="ml-2.5 size-[1.5625rem]" />
								</PrimaryButtonLink>
							)}
							{hasSave ? (
								<section data-ui="MainMenuNewGameConfirmation">
									{confirmingNewGame ? (
										<ButtonLink
											className="main-menu-tinted-action w-full rounded-xl"
											to="/action/load-game/$packageId"
											params={{
												packageId,
											}}
											search={{
												newGame: true,
											}}
											preload={false}
										>
											New Game
										</ButtonLink>
									) : (
										<Button
											className="main-menu-tinted-action w-full rounded-xl"
											onClick={() => setConfirmingNewGameFn(true)}
										>
											New Game
										</Button>
									)}
									<AnimatePresence initial={false}>
										{confirmingNewGame && (
											<motion.div
												key="cancel"
												initial={{
													height: 0,
													opacity: 0,
												}}
												animate={{
													height: "auto",
													opacity: 1,
												}}
												exit={{
													height: 0,
													opacity: 0,
												}}
												transition={{
													duration: 0.18,
													ease: "easeOut",
												}}
												className="overflow-hidden"
											>
												<div className="pt-3">
													<Button
														className="main-menu-tinted-action w-full rounded-xl"
														onClick={() =>
															setConfirmingNewGameFn(false)
														}
													>
														Cancel
													</Button>
												</div>
											</motion.div>
										)}
									</AnimatePresence>
								</section>
							) : (
								<PrimaryButtonLink
									to="/action/load-game/$packageId"
									params={{
										packageId,
									}}
									preload={false}
									className="rounded-xl"
								>
									New Game
								</PrimaryButtonLink>
							)}
						</>
					) : (
						<PrimaryButton
							className="rounded-xl"
							cursorIntent={playUnavailable ? "not-allowed" : "progress"}
							disabled
						>
							{playUnavailable ? "Play unavailable" : "Preparing Play…"}
						</PrimaryButton>
					)}
					<ButtonLink
						to="/games"
						className="main-menu-tinted-action rounded-xl"
					>
						<Tx label="My Games" />
					</ButtonLink>
					<ButtonLink
						to="/settings"
						className="main-menu-tinted-action rounded-xl"
					>
						Settings
					</ButtonLink>
					<ButtonLink
						to="/about"
						className="main-menu-tinted-action rounded-xl"
					>
						About
					</ButtonLink>
					{canExit ? (
						<Button
							className="main-menu-tinted-action rounded-xl"
							cursorIntent={exitPending ? "progress" : undefined}
							disabled={exitPending}
							onClick={() => requestExitFn(undefined)}
						>
							Exit
						</Button>
					) : null}
					<div className="flex items-center justify-center gap-4 pt-1">
						<p
							className="text-xs text-subtle"
							data-ui="SerakkiAppVersion"
						>
							v{SerakkiAppVersion}
						</p>
						{canExportDiagnostics ? (
							<button
								type="button"
								className="inline-flex cursor-pointer items-center gap-2 text-xs font-normal text-foreground underline-offset-4 transition-colors hover:text-accent hover:underline disabled:cursor-progress disabled:opacity-70"
								data-ui="ExportDiagnostics"
								disabled={diagnosticsExportPending}
								onClick={() => exportDiagnosticsFn(undefined)}
							>
								{diagnosticsExportPending ? (
									<LoaderCircle className="size-4 animate-spin" />
								) : null}
								Export diagnostics
							</button>
						) : null}
					</div>
					{match({
						catalogState,
						exitState,
						diagnosticsExportState,
					})
						.with(
							{
								catalogState: {
									type: "failed",
								},
							},
							({ catalogState }) => (
								<p className="text-center text-sm text-danger">
									Catalog failed: {String(catalogState.error)}
								</p>
							),
						)
						.with(
							{
								exitState: {
									kind: "error",
								},
							},
							({ exitState }) => (
								<p className="text-center text-sm text-danger">
									Exit failed: {String(exitState.error)}
								</p>
							),
						)
						.with(
							{
								diagnosticsExportState: {
									kind: "error",
								},
							},
							({ diagnosticsExportState }) => (
								<p className="text-center text-sm text-danger">
									Export failed: {String(diagnosticsExportState.error)}
								</p>
							),
						)
						.with(
							{
								exitState: {
									kind: "requested",
								},
							},
							() => <p className="text-center text-sm text-muted">Exit requested.</p>,
						)
						.otherwise(() => null)}
				</nav>
			</LauncherPageLayout>
		);
	},
});
