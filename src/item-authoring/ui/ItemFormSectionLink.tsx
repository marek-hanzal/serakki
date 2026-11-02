import { useContext, type ReactNode } from "react";
import { useRouter, useRouterState, useSearch } from "@tanstack/react-router";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { FormContext } from "~/item-authoring/ui/FormContext";
import type { SectionId } from "~/item-authoring/type/SectionId";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";

/** Only same-Item form navigation can promise to retain the current unsaved draft. */
export const ItemFormSectionLink = ({
	children,
	itemUid,
	sectionId,
}: {
	readonly children: ReactNode;
	readonly itemUid: string | undefined;
	readonly sectionId: SectionId;
}) => {
	const session = useContext(FormContext);
	if (
		itemUid === undefined ||
		session === undefined ||
		session.form.state.values.uid !== itemUid ||
		session.missing
	)
		return null;
	return (
		<CurrentItemSectionLink
			itemUid={itemUid}
			sectionId={sectionId}
		>
			{children}
		</CurrentItemSectionLink>
	);
};

const CurrentItemSectionLink = ({
	children,
	itemUid,
	sectionId,
}: {
	readonly children: ReactNode;
	readonly itemUid: string;
	readonly sectionId: SectionId;
}) => {
	const studioEntry = useStudioEntry();
	const navigation = useStudioShellNavigation();
	const router = useRouter();
	const search = useSearch({
		strict: false,
	});
	const source = useRouterState({
		select: (state) => state.resolvedLocation ?? state.location,
	});
	return (
		<LinkButtonLink
			data-action={`edit item ${itemUid} ${sectionId} from empty selection`}
			from={studioEntry}
			to="./items/$itemUid/form/$sectionId"
			params={{
				itemUid,
				sectionId,
			}}
			search={{
				defaultTitle: search.defaultTitle,
				create: search.create,
				resourceUid: search.resourceUid,
			}}
			disabled={!navigation.enabled}
			onClick={(event) => {
				if (!navigation.canNavigateFn() || router.state.location !== source)
					event.preventDefault();
			}}
		>
			{children}
		</LinkButtonLink>
	);
};
