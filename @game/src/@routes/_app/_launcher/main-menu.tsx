import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { LauncherStartupAtom } from "~/launcher/atom/LauncherStartupAtom";
import { LauncherPageLayout } from "~/launcher/ui/LauncherPageLayout";
import { MainMenu } from "~/launcher/ui/MainMenu";
import { serakkiIdentity } from "~/serakki-brand/constant/serakkiIdentity";

const communityLinks = [
	{
		action: "open youtube",
		href: serakkiIdentity.youtube,
		icon: (
			<path
				fillRule="evenodd"
				d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2C0 8.1 0 12 0 12s0 3.9.5 5.8a3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1c.5-1.9.5-5.8.5-5.8s0-3.9-.5-5.8ZM9.6 15.6V8.4l6.3 3.6-6.3 3.6Z"
			/>
		),
	},
	{
		action: "open discord",
		href: serakkiIdentity.discord,
		icon: (
			<path d="M20.32 4.37a19.8 19.8 0 0 0-4.89-1.52l-.6 1.23a18.3 18.3 0 0 0-5.66 0l-.6-1.23a19.8 19.8 0 0 0-4.89 1.52C.59 8.96-.25 13.44.17 17.85a19.9 19.9 0 0 0 6 3.03l1.23-2a12.9 12.9 0 0 1-1.93-.93l.47-.37a14.2 14.2 0 0 0 12.12 0l.47.37c-.62.36-1.27.67-1.93.93l1.23 2a19.9 19.9 0 0 0 6-3.03c.49-5.11-.84-9.55-3.51-13.48ZM8.02 15.13c-1.18 0-2.15-1.08-2.15-2.41s.95-2.42 2.15-2.42c1.2 0 2.17 1.09 2.15 2.42 0 1.33-.95 2.41-2.15 2.41Zm7.96 0c-1.18 0-2.15-1.08-2.15-2.41s.95-2.42 2.15-2.42c1.2 0 2.17 1.09 2.15 2.42 0 1.33-.95 2.41-2.15 2.41Z" />
		),
	},
	{
		action: "open x",
		href: serakkiIdentity.x,
		icon: (
			<path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.64 7.584H.47l8.6-9.835L0 1.154h7.594l5.243 6.932 6.064-6.933Zm-1.29 19.49h2.039L6.487 3.24H4.3l13.31 17.403Z" />
		),
	},
] as const;

export const Route = createFileRoute("/_app/_launcher/main-menu")({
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
	component: createClientOnlyFn(() => {
		const { packageId, saves } = Route.useLoaderData();
		return (
			<LauncherPageLayout
				page="main-menu"
				foregroundOverlay={
					<div
						data-ui="MainMenuCommunityLinks"
						className="pointer-events-auto absolute bottom-6 right-6 flex items-center gap-3"
					>
						{communityLinks.map(({ action, href, icon }) => (
							<a
								key={action}
								data-action={action}
								href={href}
								target="_blank"
								rel="noreferrer"
								className="flex size-10 items-center justify-center text-muted transition-colors hover:text-accent"
							>
								<svg
									viewBox="0 0 24 24"
									className="size-6"
									fill="currentColor"
								>
									{icon}
								</svg>
							</a>
						))}
					</div>
				}
			>
				<MainMenu
					packageId={packageId}
					saves={saves}
				/>
			</LauncherPageLayout>
		);
	}),
});
