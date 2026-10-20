import { ArrowLeft, UserRound } from "lucide-react";
import type { PropsWithChildren } from "react";
import { twMerge } from "tailwind-merge";
import { Canvas } from "~/ui/ui/Canvas";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { SignOutButton } from "~/authentication/ui/SignOutButton";
import { useMyAuth } from "~/my/ui/useMyAuth";

/** Handwritten game zones share a frame and borrow the document account for header actions. */
export function MyGameLayout({
	children,
	edition,
	contentClassName,
}: PropsWithChildren<{
	readonly edition: "mini" | "serakki";
	readonly contentClassName?: string;
}>) {
	const auth = useMyAuth();
	return (
		<Canvas>
			<main
				className="flex size-full flex-col overflow-auto bg-[var(--ak-editor-background)] font-[Avenir_Next,Avenir,Segoe_UI,sans-serif]"
				data-ui="MyGameLayout"
			>
				<div className="mx-auto flex min-h-full w-264 shrink-0 flex-col px-12 py-8">
					<header className="grid grid-cols-[1fr_auto_1fr] items-center gap-8 border-b border-line pb-6">
						<LinkButtonLink
							className="inline-flex items-center gap-2 justify-self-start text-sm"
							data-action="return to my games"
							to="/my/games"
							preload={false}
						>
							<ArrowLeft className="size-4" /> My Games
						</LinkButtonLink>
						<p className="text-xl font-bold tracking-[-0.055em]">
							Serakki
							{edition === "mini" ? (
								<span className="relative -top-1.5 ml-1 inline-block text-base leading-none italic text-accent">
									Mini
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
					</header>
					<div className={twMerge("flex flex-1 items-center py-16", contentClassName)}>
						{children}
					</div>
				</div>
			</main>
		</Canvas>
	);
}
