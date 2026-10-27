import { Scrollable } from "~/ui/ui/Scrollable";
import { ArrowLeft, UserRound } from "lucide-react";
import type { PropsWithChildren, ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import { Canvas } from "~/ui/ui/Canvas";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { SignOutButton } from "~/authentication/ui/SignOutButton";
import { useMyAuth } from "~/my/ui/useMyAuth";
import { PlaytestNotice } from "~/playtest/ui/PlaytestNotice";
import { useMyVisitNavigation } from "./useMyVisitNavigation";

/** Product zones share account chrome; an optional intro fills its first viewport before the story. */
export function MyGameLayout({
	children,
	intro,
	edition,
	contentClassName,
	back,
}: PropsWithChildren<{
	readonly edition: "mini" | "serakki" | "studio";
	readonly contentClassName?: string;
	readonly intro?: ReactNode;
	readonly back?: ReactNode;
}>) {
	const auth = useMyAuth();
	const navigation = useMyVisitNavigation();
	return (
		<Canvas>
			<Scrollable
				as="main"
				className="flex size-full flex-col bg-[var(--ak-studio-background)] font-[Avenir_Next,Avenir,Segoe_UI,sans-serif]"
				data-ui="MyGameLayout"
			>
				<div className="flex min-h-full shrink-0 flex-col">
					{/* @PLAYTEST Remove this account-page banner when the phase closes. */}
					<PlaytestNotice />
					<div className="mx-auto flex w-264 shrink-0 flex-1 flex-col px-12 py-8">
						<header className="grid grid-cols-[1fr_auto_1fr] items-center gap-8 border-b border-line pb-6">
							{back ?? (
								<LinkButtonLink
									className="inline-flex items-center gap-2 justify-self-start text-sm"
									data-action="return to hub"
									to="/my/hub"
									preload={false}
									disabled={navigation.blocked}
									onClick={(event) => {
										if (!navigation.readAdmittedFn()) event.preventDefault();
									}}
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
									disabled={navigation.blocked}
									onClick={(event) => {
										if (!navigation.readAdmittedFn()) event.preventDefault();
									}}
								>
									<UserRound className="size-5" />
								</LinkButtonLink>
								<SignOutButton
									signOutFx={auth.signOutFx}
									appearance="plain"
								/>
							</div>
						</header>
						<div
							className={twMerge("flex flex-1 items-center py-16", contentClassName)}
						>
							{intro === undefined ? children : intro}
						</div>
					</div>
				</div>
				{intro === undefined ? null : (
					<div className="mx-auto w-264 shrink-0 px-12 pb-8">{children}</div>
				)}
			</Scrollable>
		</Canvas>
	);
}
