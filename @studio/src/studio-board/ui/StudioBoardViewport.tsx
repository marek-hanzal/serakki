import {
	useCallback,
	useLayoutEffect,
	useRef,
	useState,
	type ReactNode,
	type RefObject,
} from "react";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { useRouteVisit } from "~studio/authoring-shell/ui/useRouteVisit";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { hasModifierKeyFn } from "~/primitive/fn/hasModifierKeyFn";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

namespace useStudioBoardViewportController {
	export interface Props {
		readonly projectId: string;
	}
	export interface Output {
		readonly fullscreen: boolean;
		readonly viewportRef: RefObject<HTMLDivElement | null>;
	}
}

const useStudioBoardViewportController = ({
	projectId,
}: useStudioBoardViewportController.Props): useStudioBoardViewportController.Output => {
	const [fullscreen, setFullscreenFn] = useState(false);
	const viewportRef = useRef<HTMLDivElement>(null);
	const navigation = useStudioShellNavigation();
	// Router intent can leave this Board before React retires its still-mounted viewport.
	const ownsVisitFn = useRouteVisit({
		enabled: navigation.enabled,
		canNavigateFn: navigation.canNavigateFn,
		route: {
			path: "/studio/$projectId/board",
			params: {
				projectId,
			},
		},
	});
	const toggleFn = useCallback(() => {
		if (!ownsVisitFn()) return false;
		setFullscreenFn((current) => !current);
		return true;
	}, [
		ownsVisitFn,
	]);

	useLayoutEffect(() => {
		let active = true;
		const onKeyDownFn = (event: KeyboardEvent) => {
			if (
				// biome-ignore lint/plugin/review-long-condition: The Board accepts only active, unhandled, unmodified key presses outside key repeat and input composition.
				!active ||
				event.defaultPrevented ||
				event.repeat ||
				event.isComposing ||
				hasModifierKeyFn(event)
			)
				return;
			if (event.key.toLowerCase() !== "f") return;
			const target = event.target instanceof Element ? event.target : document.activeElement;
			if (
				target?.closest(
					'input, textarea, select, [contenteditable]:not([contenteditable="false"])',
				)
			)
				return;
			if (toggleFn()) event.preventDefault();
		};
		window.addEventListener("keydown", onKeyDownFn);
		return () => {
			active = false;
			window.removeEventListener("keydown", onKeyDownFn);
		};
	}, [
		toggleFn,
	]);

	useLayoutEffect(() => {
		// Covered toolbar controls must not retain keyboard activation during a take.
		if (fullscreen)
			viewportRef.current?.focus({
				preventScroll: true,
			});
	}, [
		fullscreen,
	]);

	return {
		fullscreen,
		viewportRef,
	};
};

interface StudioBoardViewportProps extends useStudioBoardViewportController.Props {
	readonly children: ReactNode;
	readonly header: ReactNode;
}

/** Expands the retained Board by hiding Studio chrome, without replacing its game or canvas. */
export const StudioBoardViewport = ({ children, header, projectId }: StudioBoardViewportProps) => {
	const { fullscreen, viewportRef } = useStudioBoardViewportController({
		projectId,
	});
	return (
		<div
			ref={viewportRef}
			tabIndex={-1}
			className="size-full min-h-0 min-w-0 outline-none"
			{...readDataUiFn({
				dataUi: "StudioBoardViewport",
				state: {
					fullscreen,
				},
			})}
		>
			<StudioSectionPage
				contentMode="viewport"
				headerHidden={fullscreen}
				header={header}
			>
				{children}
			</StudioSectionPage>
		</div>
	);
};
