import { createClientOnlyFn } from "@tanstack/react-start";
import { useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { EditorGraphProvider } from "~/graph/ui/EditorGraphProvider";
import { Tx } from "~/translation/ui/Tx";
import { getRouteApi, Outlet } from "@tanstack/react-router";
import { EditorProjectProvider } from "~/authoring-session/ui/EditorProjectProvider";
import { Button } from "~/ui/ui/Button";
import { EditorProjectReplacementBoundary } from "~/authoring-session/ui/EditorProjectReplacementBoundary";
import { EditorShell } from "~/authoring-shell/ui/EditorShell";
import { useEditorHostNavigation } from "~/authoring-shell/ui/useEditorHostNavigation";
import { ProjectResourceUrlProvider } from "~/authoring-session/ui/ProjectResourceUrlProvider";

import * as AtomRef from "effect/reactivity/AtomRef";

export const createStudioProjectIdViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId"
			| "/my/studio/$projectId"
			| "/editor-demo/studio/$projectId",
	) => {
		const useEditorRecoveryNavigation = () => {
			const navigation = useEditorHostNavigation();
			const { projectId } = getRouteApi(routeId).useParams();
			const owner = useMemo(() => {
				const pending = AtomRef.make(false);
				return {
					pending,
					signal: AbortSignal.abort(),
					readPendingFn: () => pending.value,
					subscribePendingFn: (notifyFn: () => void) => pending.subscribe(notifyFn),
				};
			}, [
				projectId,
				navigation,
			]);
			// A failed entry still owns Back admission; retirement revokes only its host waiter.
			useLayoutEffect(() => {
				const lifetime = new AbortController();
				owner.signal = lifetime.signal;
				return () => lifetime.abort();
			}, [
				owner,
			]);
			const pending = useSyncExternalStore(
				owner.subscribePendingFn,
				owner.readPendingFn,
				owner.readPendingFn,
			);
			const backFn = async () => {
				const signal = owner.signal;
				if (signal.aborted || owner.pending.value) return;
				owner.pending.set(true);
				try {
					await navigation.leaveFn("back", signal);
				} catch (cause) {
					if (!signal.aborted)
						console.error("Editor recovery could not return to its host.", cause);
				} finally {
					if (!signal.aborted) owner.pending.set(false);
				}
			};
			return {
				backFn,
				pending,
			};
		};
		const EditorProjectErrorPage = ({ error }: { readonly error: unknown }) => {
			const navigation = useEditorRecoveryNavigation();
			return (
				<main
					className="grid h-full place-items-center bg-canvas p-[var(--ak-viewport-padding)] text-foreground"
					data-ui="EditorProjectErrorPage"
				>
					<section className="w-full max-w-xl rounded-2xl border border-danger/40 bg-surface p-6 shadow-2xl">
						<h1 className="text-2xl font-semibold">
							<Tx label="Editor project could not be opened" />
						</h1>
						<p className="mt-3 break-words text-sm leading-6 text-danger">
							{error instanceof Error ? error.message : String(error)}
						</p>
						<div className="mt-6 flex flex-wrap gap-3">
							<Button
								data-action="go back"
								disabled={navigation.pending}
								cursorIntent={navigation.pending ? "progress" : undefined}
								onClick={navigation.backFn}
							>
								<Tx label="Back" />
							</Button>
						</div>
					</section>
				</main>
			);
		};
		return {
			component: () => {
				const project = getRouteApi(routeId).useLoaderData();
				return (
					<EditorProjectProvider loaded={project}>
						<EditorProjectReplacementBoundary>
							<EditorGraphProvider>
								<ProjectResourceUrlProvider>
									<EditorShell>
										<Outlet />
									</EditorShell>
								</ProjectResourceUrlProvider>
							</EditorGraphProvider>
						</EditorProjectReplacementBoundary>
					</EditorProjectProvider>
				);
			},
			errorComponent: ({ error }: { readonly error: unknown }) => (
				<EditorProjectErrorPage error={error} />
			),
		};
	},
);
