import {
	CatchBoundary,
	createHashHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { Effect } from "effect";
import { createRoot } from "react-dom/client";
import { mountAuthenticatedDocumentFx } from "~/authentication/fx/mountAuthenticatedDocumentFx";
import { My } from "./My";
import { MyProfile } from "./MyProfile";
import { MyGames } from "./MyGames";
import { MyCatalog } from "./MyCatalog";

/** Mounts one authenticated account router; its view retires before its history. */
export const mountMyFx = ({
	element,
	apiUrl,
	myUrl,
	catalogUrls = [],
}: {
	readonly element: HTMLElement;
	readonly apiUrl: string;
	readonly myUrl: string;
	readonly catalogUrls?: readonly string[];
}) =>
	mountAuthenticatedDocumentFx({
		element,
		apiUrl,
		myUrl,
		mountFx: (auth) =>
			Effect.gen(function* () {
				const history = yield* Effect.acquireRelease(
					Effect.sync(() => createHashHistory()),
					(history) => Effect.sync(() => history.destroy()),
				);
				const route = createRootRoute({
					component: () => <My signOutFx={auth.signOutFx} />,
				});
				const router = createRouter({
					history,
					routeTree: route.addChildren([
						createRoute({
							getParentRoute: () => route,
							path: "/",
							component: () => <MyProfile user={auth.user} />,
						}),
						createRoute({
							getParentRoute: () => route,
							path: "/games",
							component: MyGames,
						}),
						createRoute({
							getParentRoute: () => route,
							path: "/catalog",
							component: () => (
								<MyCatalog
									apiUrl={apiUrl}
									catalogUrls={catalogUrls}
									fetchFn={auth.fetchFn}
								/>
							),
						}),
					]),
				});
				const root = yield* Effect.acquireRelease(
					Effect.sync(() => createRoot(element)),
					// Viewport retirement starts during the outer React commit. Join inner
					// unmount outside that commit before this Scope destroys router history.
					(root) =>
						Effect.promise(async () => {
							await Promise.resolve();
							root.unmount();
						}),
				);
				root.render(
					<CatchBoundary
						getResetKey={() => "my"}
						errorComponent={() => (
							<div className="grid size-full place-items-center">
								<div className="text-center">
									<p>Serakki couldn’t open.</p>
									<button
										className="mt-4 cursor-pointer text-accent"
										type="button"
										onClick={() => window.location.reload()}
									>
										Reload
									</button>
								</div>
							</div>
						)}
						onCatch={(cause) => console.error("My failed.", cause)}
					>
						<RouterProvider router={router} />
					</CatchBoundary>,
				);
			}),
	});
