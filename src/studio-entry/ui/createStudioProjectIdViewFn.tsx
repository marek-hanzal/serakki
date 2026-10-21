import { createClientOnlyFn } from "@tanstack/react-start";
import { useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { StudioGraphProvider } from "~/graph/ui/StudioGraphProvider";
import { Tx } from "~/translation/ui/Tx";
import { getRouteApi, Outlet } from "@tanstack/react-router";
import { StudioProjectProvider } from "~/authoring-session/ui/StudioProjectProvider";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { FailureScreen } from "~/ui/ui/FailureScreen";
import { StudioProjectReplacementBoundary } from "~/authoring-session/ui/StudioProjectReplacementBoundary";
import { StudioShell } from "~/authoring-shell/ui/StudioShell";
import { useStudioHostNavigation } from "~/authoring-shell/ui/useStudioHostNavigation";
import { ProjectResourceUrlProvider } from "~/authoring-session/ui/ProjectResourceUrlProvider";

import * as AtomRef from "effect/reactivity/AtomRef";

export const createStudioProjectIdViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId"
			| "/my/studio/$projectId"
			| "/studio-demo/studio/$projectId",
	) => {
		const useStudioRecoveryNavigation = () => {
			const navigation = useStudioHostNavigation();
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
						console.error("Studio recovery could not return to its host.", cause);
				} finally {
					if (!signal.aborted) owner.pending.set(false);
				}
			};
			return {
				backFn,
				pending,
			};
		};
		const StudioProjectErrorPage = () => {
			const navigation = useStudioRecoveryNavigation();
			return (
				<FailureScreen
					dataUi="StudioProjectErrorPage"
					title={<Tx label="Studio project could not be opened" />}
					description="Something went wrong while opening this project. Return to your workshop and try again."
					action={
						<PrimaryButton
							data-action="go back"
							disabled={navigation.pending}
							cursorIntent={navigation.pending ? "progress" : undefined}
							onClick={navigation.backFn}
						>
							<Tx label="Back" />
						</PrimaryButton>
					}
				/>
			);
		};
		return {
			component: () => {
				const project = getRouteApi(routeId).useLoaderData();
				return (
					<StudioProjectProvider loaded={project}>
						<StudioProjectReplacementBoundary>
							<StudioGraphProvider>
								<ProjectResourceUrlProvider>
									<StudioShell>
										<Outlet />
									</StudioShell>
								</ProjectResourceUrlProvider>
							</StudioGraphProvider>
						</StudioProjectReplacementBoundary>
					</StudioProjectProvider>
				);
			},
			errorComponent: StudioProjectErrorPage,
		};
	},
);
