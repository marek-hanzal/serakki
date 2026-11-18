import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { isMatching, match } from "ts-pattern";
import { useAtomValue } from "@effect/atom-react";
import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Info, Library, LogOut, Settings2 } from "lucide-react";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { useGames } from "~/game-selector/ui/useGames";
import { LinkButton } from "~/ui/ui/LinkButton";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { MenuStyle } from "~/ui/constant/MenuStyle";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { LauncherStartupAtom } from "~/launcher/atom/LauncherStartupAtom";
import { useMainMenuNavigationController } from "~/launcher/ui/useMainMenuNavigationController";
import { LauncherPageLayout } from "~/launcher/ui/LauncherPageLayout";
import { MainMenu } from "~/launcher/ui/MainMenu";
import { DiagnosticsFilesAvailabilityAtom } from "~/application-diagnostics/atom/DiagnosticsFilesAvailabilityAtom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { ExportDiagnosticsAtom } from "~/application-diagnostics/atom/ExportDiagnosticsAtom";
import { serakkiIdentity } from "~/serakki-brand/constant/serakkiIdentity";
import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";
import { loadProjectCatalogFx } from "~/project-authoring/fx/loadProjectCatalogFx";

export const Route = createFileRoute("/desktop/_launcher/main-menu")({
	staleTime: 0,
	loader: ({ context, abortController }) =>
		context.rendererRuntime.runPromise(
			Effect.gen(function* () {
				const { defaultPackageId: packageId } = yield* Atom.getResult(LauncherStartupAtom, {
					suspendOnWaiting: true,
				});
				const storage = yield* GameSaveStorage;
				const { saves } = yield* Effect.all(
					{
						saves:
							packageId === null
								? Effect.succeed([])
								: storage.listFx({
										packageId,
									}),
						projects:
							SerakkiBuild.mode === "game"
								? loadProjectCatalogFx({
										refresh: false,
									})
								: Effect.void,
					},
					{
						concurrency: "unbounded",
					},
				);
				return {
					packageId,
					saves,
				};
			}),
			{
				signal: abortController.signal,
			},
		),
	component: createClientOnlyFn(() => {
		const { translate } = useGameTranslation();

		const diagnosticsFiles = useAtomValue(DiagnosticsFilesAvailabilityAtom);
		const canExportDiagnostics =
			AsyncResult.isSuccess(diagnosticsFiles) && diagnosticsFiles.value.canExport;
		const { packageId, saves } = Route.useLoaderData();
		const { state: catalogState } = useGames();
		const diagnosticsExportState = useAtomValue(ExportDiagnosticsAtom);
		const diagnosticsExportPending = diagnosticsExportState.kind === "pending";
		const defaultPackageAvailable =
			packageId !== null &&
			match(catalogState)
				.with(
					{
						type: "ready",
					},
					({ games }) => games.some((directory) => directory.packageId === packageId),
				)
				.otherwise(() => false);

		const navigation = useMainMenuNavigationController({
			packageId: defaultPackageAvailable ? packageId : null,
			saves,
		});
		const { canExit, exitState } = navigation;

		if (
			isMatching(
				{
					kind: "fatal",
				},
				diagnosticsExportState,
			)
		)
			throw diagnosticsExportState.cause;

		return (
			<LauncherPageLayout
				page="main-menu"
				foregroundOverlay={
					<div
						data-ui="MainMenuCommunityLinks"
						className="pointer-events-auto absolute bottom-6 right-6 flex items-center gap-3"
					>
						<a
							data-action="open youtube"
							href={serakkiIdentity.youtube}
							target="_blank"
							rel="noreferrer"
							className="flex size-10 items-center justify-center text-muted transition-colors hover:text-accent"
						>
							<svg
								viewBox="0 0 24 24"
								className="size-6"
								fill="currentColor"
							>
								<path
									fillRule="evenodd"
									d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2C0 8.1 0 12 0 12s0 3.9.5 5.8a3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1c.5-1.9.5-5.8.5-5.8s0-3.9-.5-5.8ZM9.6 15.6V8.4l6.3 3.6-6.3 3.6Z"
								/>
							</svg>
						</a>

						<a
							data-action="open discord"
							href={serakkiIdentity.discord}
							target="_blank"
							rel="noreferrer"
							className="flex size-10 items-center justify-center text-muted transition-colors hover:text-accent"
						>
							<svg
								viewBox="0 0 24 24"
								className="size-6"
								fill="currentColor"
							>
								<path d="M20.32 4.37a19.8 19.8 0 0 0-4.89-1.52l-.6 1.23a18.3 18.3 0 0 0-5.66 0l-.6-1.23a19.8 19.8 0 0 0-4.89 1.52C.59 8.96-.25 13.44.17 17.85a19.9 19.9 0 0 0 6 3.03l1.23-2a12.9 12.9 0 0 1-1.93-.93l.47-.37a14.2 14.2 0 0 0 12.12 0l.47.37c-.62.36-1.27.67-1.93.93l1.23 2a19.9 19.9 0 0 0 6-3.03c.49-5.11-.84-9.55-3.51-13.48ZM8.02 15.13c-1.18 0-2.15-1.08-2.15-2.41s.95-2.42 2.15-2.42c1.2 0 2.17 1.09 2.15 2.42 0 1.33-.95 2.41-2.15 2.41Zm7.96 0c-1.18 0-2.15-1.08-2.15-2.41s.95-2.42 2.15-2.42c1.2 0 2.17 1.09 2.15 2.42 0 1.33-.95 2.41-2.15 2.41Z" />
							</svg>
						</a>
						<a
							data-action="open x"
							href={serakkiIdentity.x}
							target="_blank"
							rel="noreferrer"
							className="flex size-10 items-center justify-center text-muted transition-colors hover:text-accent"
						>
							<svg
								viewBox="0 0 24 24"
								className="size-6"
								fill="currentColor"
							>
								<path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.64 7.584H.47l8.6-9.835L0 1.154h7.594l5.243 6.932 6.064-6.933Zm-1.29 19.49h2.039L6.487 3.24H4.3l13.31 17.403Z" />
							</svg>
						</a>
					</div>
				}
			>
				<MainMenu
					packageId={defaultPackageAvailable ? packageId : null}
					catalogPending={catalogState.type === "loading"}
					saves={saves}
					secondaryActions={
						<>
							{SerakkiBuild.mode === "game" ? (
								<LinkButtonLink
									data-action="open my games"
									disabled={navigation.blocked}
									onClick={(event) => {
										if (!navigation.canNavigateFn()) event.preventDefault();
									}}
									to="/desktop/games"
									preload="render"
									className={MenuStyle.action}
								>
									<Library className="size-5" />
									{translate("My Games")}
								</LinkButtonLink>
							) : null}
							<LinkButtonLink
								data-action="open settings"
								disabled={navigation.blocked}
								onClick={(event) => {
									if (!navigation.canNavigateFn()) event.preventDefault();
								}}
								to="/desktop/settings"
								className={MenuStyle.action}
							>
								<Settings2 className="size-5" />
								{translate("Settings")}
							</LinkButtonLink>
							<LinkButtonLink
								data-action="open about"
								disabled={navigation.blocked}
								onClick={(event) => {
									if (!navigation.canNavigateFn()) event.preventDefault();
								}}
								to="/desktop/about"
								className={MenuStyle.action}
							>
								<Info className="size-5" />
								{translate("About")}
							</LinkButtonLink>
							{canExit ? (
								<LinkButton
									data-action="exit serakki"
									className={MenuStyle.action}
									cursorIntent={
										exitState.kind === "pending" ? "progress" : undefined
									}
									disabled={navigation.blocked}
									onClick={navigation.requestExitFn}
								>
									<LogOut className="size-5" />
									{translate("Exit")}
								</LinkButton>
							) : null}
						</>
					}
					renderGameLinkFn={({
						children,
						className,
						newGame,
						primary,
						disabled,
						admitFn,
					}) => {
						if (packageId === null) return null;
						const Link = primary ? PrimaryButtonLink : LinkButtonLink;
						return (
							<Link
								data-action={newGame ? "start new game" : "continue game"}
								to="/desktop/enter-game/$packageId"
								params={{
									packageId,
								}}
								search={
									newGame
										? {
												newGame: true,
											}
										: {}
								}
								preload={false}
								disabled={disabled || navigation.blocked}
								onClick={(event) => {
									// Modified clicks do not enter the Router's navigation command.
									if (
										// biome-ignore lint/plugin/review-long-condition: Only an unmodified primary click belongs to Router navigation. Every modifier keeps native link behavior.
										event.button !== 0 ||
										event.metaKey ||
										event.altKey ||
										event.ctrlKey ||
										event.shiftKey
									)
										return;
									if (
										!event.defaultPrevented &&
										(!navigation.canNavigateFn() || !admitFn())
									)
										event.preventDefault();
								}}
								className={className}
							>
								{children}
							</Link>
						);
					}}
				>
					<div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line/70 px-4 pt-5">
						<p
							className="text-xs text-subtle"
							data-ui="SerakkiAppVersion"
						>
							v{SerakkiAppVersion}
						</p>
						{canExportDiagnostics ? (
							<button
								data-action="export diagnostics"
								type="button"
								className="inline-flex cursor-pointer items-center gap-2 text-xs font-normal text-muted underline-offset-4 transition-colors hover:text-accent hover:underline disabled:cursor-progress disabled:opacity-70"
								data-ui="ExportDiagnostics"
								disabled={diagnosticsExportPending || navigation.blocked}
								onClick={navigation.requestDiagnosticsExportFn}
							>
								{translate("Export diagnostics")}
							</button>
						) : null}
					</div>
					{navigation.error === undefined ? null : (
						<p
							data-ui="MainMenuNavigationError"
							className="text-center text-sm text-danger"
						>
							{translate("Navigation failed:")} {translate(navigation.error)}
						</p>
					)}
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
									{translate("Catalog failed:")} {String(catalogState.error)}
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
									{translate("Exit failed:")} {String(exitState.error)}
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
									{translate("Export failed:")}{" "}
									{String(diagnosticsExportState.error)}
								</p>
							),
						)
						.with(
							{
								exitState: {
									kind: "requested",
								},
							},
							() => (
								<p className="text-center text-sm text-muted">
									{translate("Exit requested.")}
								</p>
							),
						)
						.otherwise(() => null)}
				</MainMenu>
			</LauncherPageLayout>
		);
	}),
});
