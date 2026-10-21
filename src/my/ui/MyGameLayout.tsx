import { ArrowLeft, UserRound } from "lucide-react";
import type { PropsWithChildren, ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import { Canvas } from "~/ui/ui/Canvas";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { SignOutButton } from "~/authentication/ui/SignOutButton";
import { useMyAuth } from "~/my/ui/useMyAuth";
import { PlaytestNotice } from "~/playtest/ui/PlaytestNotice";

/** Handwritten product zones share a frame and borrow the document account for header actions. */
export function MyGameLayout({
	children,
	edition,
	contentClassName,
	back,
}: PropsWithChildren<{
	readonly edition: "mini" | "serakki" | "studio";
	readonly contentClassName?: string;
	readonly back?: ReactNode;
}>) {
	const auth = useMyAuth();
	return (
		<Canvas>
			<main
				className="flex size-full flex-col overflow-auto bg-[var(--ak-editor-background)] font-[Avenir_Next,Avenir,Segoe_UI,sans-serif]"
				data-ui="MyGameLayout"
			>
				<div className="mx-auto flex min-h-full w-264 shrink-0 flex-col px-12 py-8">
					<header className="grid grid-cols-[1fr_auto_1fr] items-center gap-x-8 gap-y-4 border-b border-line pb-6">
						{back ?? (
							<LinkButtonLink
								className="inline-flex items-center gap-2 justify-self-start text-sm"
								data-action="return to hub"
								to="/my/hub"
								preload={false}
							>
								<ArrowLeft className="size-4" /> Hub
							</LinkButtonLink>
						)}
						<p className="text-xl font-bold tracking-[-0.055em]">
							Serakki
							{edition !== "serakki" ? (
								<span className="relative -top-1.5 ml-1 inline-block text-base leading-none italic text-accent">
									{edition === "mini" ? "Mini" : "Studio"}
								</span>
							) : (
								<span className="text-accent">.</span>
							)}
						</p>
						<div
							className="flex items-center gap-1 justify-self-end"
							data-ui="MyGameAccount"
						>
							<LinkButtonLink
								className="grid size-11 place-items-center text-foreground hover:text-accent hover:no-underline"
								data-action="open profile"
								to="/my/profile"
								preload={false}
							>
								<UserRound className="size-5" />
							</LinkButtonLink>
							<SignOutButton
								signOutFx={auth.signOutFx}
								appearance="plain"
							/>
						</div>
						<PlaytestNotice className="col-span-full" />
					</header>
					<div className={twMerge("flex flex-1 items-center py-16", contentClassName)}>
						{children}
					</div>
				</div>
			</main>
		</Canvas>
	);
}
