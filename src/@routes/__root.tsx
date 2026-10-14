import {
	createRootRouteWithContext,
	HeadContent,
	Outlet,
	Scripts,
	useRouter,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Effect } from "effect";
import { Canvas } from "~/ui/ui/Canvas";
import { RootFatalErrorView } from "~/application-shell/ui/RootFatalErrorView";
import { useAtomValue } from "@effect/atom-react";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import type { RootContext } from "~/application-shell/context/RootContext";
import { SerakkiWindowTitle } from "~/application-build/constant/SerakkiWindowTitle";

const RootRouteFatalErrorView = ({ error }: { readonly error: unknown }) => {
	const router = useRouter();
	const forceCloseFx = useAtomValue(RendererLifecycleOwnerAtom)?.forceCloseFx;

	return (
		<RootFatalErrorView
			error={error}
			onCloseFn={
				forceCloseFx === undefined
					? undefined
					: () =>
							router.options.context.rendererRuntime.runSync(
								forceCloseFx.pipe(Effect.orDie),
							)
			}
		/>
	);
};

const RootShell = ({ children }: { readonly children: ReactNode }) => {
	// The existing Electron renderer mounts RouterProvider inside #root.
	if (typeof window !== "undefined") return <>{children}</>;
	return (
		<html
			lang="en"
			data-accent="rose"
			style={{
				background: "#000",
				colorScheme: "dark",
			}}
		>
			<head>
				<meta charSet="UTF-8" />
				<meta
					name="viewport"
					content="width=device-width, initial-scale=1.0"
				/>
				<title>{SerakkiWindowTitle}</title>
				{/* This must paint before the renderer bundle and its CSS load. */}
				<style>{`
					[data-ui="StartupLoading"] {
						position: fixed;
						inset: 0;
						display: grid;
						place-items: center;
						background: #000;
						cursor: wait;
					}

					[data-ui="StartupLoading"]::after {
						content: "";
						width: 36px;
						height: 36px;
						box-sizing: border-box;
						border: 3px solid #f05bb830;
						border-top-color: #f05bb8;
						border-radius: 50%;
						animation: startup-loading-spin 900ms linear infinite;
					}

					@keyframes startup-loading-spin {
						to { transform: rotate(360deg); }
					}
				`}</style>
				<HeadContent />
			</head>
			<body
				style={{
					background: "#000",
				}}
			>
				<div id="root">
					<main data-ui="StartupLoading" />
					{children}
				</div>
				<Scripts />
			</body>
		</html>
	);
};

export const Route = createRootRouteWithContext<RootContext>()({
	ssr: false,
	shellComponent: RootShell,
	/** Mounting the root viewport must never imply a playable Game resource. */
	component: () => (
		<Canvas>
			<Outlet />
		</Canvas>
	),
	errorComponent: ({ error }) => <RootRouteFatalErrorView error={error} />,
});
