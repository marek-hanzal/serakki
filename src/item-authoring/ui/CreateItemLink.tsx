import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { LinkButtonLink } from "~/ui/ui/LinkButton";
import { createId } from "@paralleldrive/cuid2";
import { resolvePath, useRouter } from "@tanstack/react-router";
import {
	forwardRef,
	useImperativeHandle,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { useEditorShellNavigation } from "~/authoring-shell/ui/EditorShell";
import { ButtonLink, PrimaryButtonLink } from "~/ui/ui/Button";
import { useSectionShortcuts } from "~/ui/ui/useSectionShortcuts";

interface CreateItemLinkProps {
	readonly projectId: string;
	readonly children: ReactNode;
	readonly className?: string;
	readonly dataUi?: string;
	readonly defaultTitle?: string;
	readonly resourceUid?: string;
	readonly shortcut?: string;
	readonly variant?: "default" | "primary" | "link";
}

/** Carries explicit creation intent and its seed values into the item form. */
export const CreateItemLink = forwardRef<HTMLAnchorElement, CreateItemLinkProps>(
	function CreateItemLink(
		{
			projectId,
			children,
			className,
			dataUi,
			defaultTitle,
			resourceUid,
			shortcut,
			variant = "default",
		},
		forwardedRef,
	) {
		const studioEntry = useStudioEntry();
		const router = useRouter();
		const navigation = useEditorShellNavigation();
		const owner = useMemo(
			() => ({
				active: false,
			}),
			[
				projectId,
				resourceUid,
				defaultTitle,
				shortcut,
				navigation.enabled,
				router,
				studioEntry,
			],
		);
		useLayoutEffect(() => {
			owner.active = true;
			return () => {
				owner.active = false;
			};
		}, [
			owner,
		]);
		const canCreateFn = () => {
			if (!owner.active || !navigation.enabled || !navigation.canNavigateFn()) return false;
			const routeId = resolvePath(
				studioEntry,
				resourceUid === undefined ? "./editor/items/list" : "./artwork/$resourceUid/detail",
				"preserve",
			);
			// Pending replacement or departure retires the source before its anchor is unmounted.
			return router
				.matchRoutes(router.state.location)
				.some(
					(match) =>
						match.routeId === routeId &&
						"projectId" in match.params &&
						match.params.projectId === projectId &&
						(resourceUid === undefined ||
							("resourceUid" in match.params &&
								match.params.resourceUid === resourceUid)),
				);
		};

		const [uid] = useState(createId);
		const linkRef = useRef<HTMLAnchorElement>(null);
		useImperativeHandle(forwardedRef, () => linkRef.current!);
		useSectionShortcuts({
			enabled: navigation.enabled,
			options:
				shortcut === undefined
					? []
					: [
							{
								shortcut,
							},
						],
			onSelectFn: () => {
				if (canCreateFn()) linkRef.current?.click();
			},
		});
		const Component = {
			default: ButtonLink,
			primary: PrimaryButtonLink,
			link: LinkButtonLink,
		}[variant];
		return (
			<Component
				data-action="create item"
				disabled={!navigation.enabled}
				onClick={(event) => {
					if (!canCreateFn()) event.preventDefault();
				}}
				from={studioEntry}
				ref={linkRef}
				to="./editor/items/$itemUid/form/$sectionId"
				params={{
					projectId,
					itemUid: uid,
					sectionId: "identity",
				}}
				search={{
					create: true,
					defaultTitle,
					resourceUid,
				}}
				className={className}
				data-ui={dataUi}
			>
				{children}
			</Component>
		);
	},
);
