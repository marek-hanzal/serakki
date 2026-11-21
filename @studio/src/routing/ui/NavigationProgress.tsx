import { useRouterState } from "@tanstack/react-router";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import "./navigation-progress.css";

/**
 * Router foreground work is the only loading authority; CSS owns the illustrative progress.
 * `studio-shell` shows it only while a StudioShell is mounted; `document` shows it on every page.
 */
export function NavigationProgress({ scope }: { readonly scope: "document" | "studio-shell" }) {
	const pending = useRouterState({
		select: (state) => state.status === "pending",
	});
	return (
		<div
			{...readDataUiFn({
				dataUi: "NavigationProgress",
				state: {
					pending,
					scope,
				},
			})}
		/>
	);
}
