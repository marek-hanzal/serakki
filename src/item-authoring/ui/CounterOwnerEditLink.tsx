import { useRouter, useRouterState } from "@tanstack/react-router";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";

export const CounterOwnerEditLink = ({
	itemUid,
	counterUid,
}: {
	readonly itemUid: string;
	readonly counterUid?: string;
}) => {
	const studioEntry = useStudioEntry();
	const { projectId } = useStudioProject();
	const navigation = useStudioShellNavigation();
	const router = useRouter();
	const source = useRouterState({
		select: (state) => state.resolvedLocation ?? state.location,
	});
	return (
		<LinkButtonLink
			data-action={`edit counter ${counterUid ?? "definitions"} on item ${itemUid}`}
			from={studioEntry}
			to="./items/$itemUid/form/$sectionId"
			params={{
				projectId,
				itemUid,
				sectionId: "identity",
			}}
			search={{
				counterUid,
			}}
			disabled={!navigation.enabled}
			onClick={(event) => {
				if (!navigation.canNavigateFn() || router.state.location !== source)
					event.preventDefault();
			}}
		>
			Edit on owning Item
		</LinkButtonLink>
	);
};
