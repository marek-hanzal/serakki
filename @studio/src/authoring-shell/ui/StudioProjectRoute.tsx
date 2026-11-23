import { createClientOnlyFn } from "@tanstack/react-start";
import { useState } from "react";
import { getRouteApi, Outlet } from "@tanstack/react-router";
import { StudioProjectProvider } from "~studio/authoring-session/ui/StudioProjectProvider";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { FailureScreen } from "~/primitive/ui/FailureScreen";
import { StudioProjectReplacementBoundary } from "~studio/authoring-session/ui/StudioProjectReplacementBoundary";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { useStudioHostNavigation } from "~studio/authoring-shell/ui/useStudioHostNavigation";
import { ProjectResourceUrlProvider } from "~studio/authoring-session/ui/ProjectResourceUrlProvider";

const route = getRouteApi("/_app/studio/$projectId");

const StudioProjectErrorPage = () => {
	const navigation = useStudioHostNavigation();
	const [pending, setPendingFn] = useState(false);
	const backFn = async () => {
		setPendingFn(true);
		try {
			await navigation.leaveFn();
		} catch (cause) {
			console.error("Studio recovery could not return to its host.", cause);
		} finally {
			setPendingFn(false);
		}
	};
	return (
		<FailureScreen
			dataUi="StudioProjectErrorPage"
			title="Studio project could not be opened"
			description="Something went wrong while opening this project. Return to your workshop and try again."
			action={
				<PrimaryButton
					data-action="go back"
					disabled={pending}
					cursorIntent={pending ? "progress" : undefined}
					onClick={backFn}
				>
					Back
				</PrimaryButton>
			}
		/>
	);
};

export const StudioProjectRoute = {
	component: createClientOnlyFn(() => {
		const project = route.useLoaderData();
		return (
			<StudioProjectProvider loaded={project}>
				<StudioProjectReplacementBoundary>
					<ProjectResourceUrlProvider>
						<StudioShell>
							<Outlet />
						</StudioShell>
					</ProjectResourceUrlProvider>
				</StudioProjectReplacementBoundary>
			</StudioProjectProvider>
		);
	}),
	errorComponent: createClientOnlyFn(StudioProjectErrorPage),
};
