import { Scrollable } from "~/ui/ui/Scrollable";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Mail } from "lucide-react";
import { SignOutButton } from "~/authentication/ui/SignOutButton";
import { Canvas } from "~/ui/ui/Canvas";
import { useMyAuth } from "~/my/ui/useMyAuth";
import { PlaytestNotice } from "~/playtest/ui/PlaytestNotice";
import { MailSubscriptions } from "~/mail-subscription/ui/MailSubscriptions";
import type { PurchaseContractSummarySchema } from "~/purchase-contract/schema/PurchaseContractSummarySchema";
import { PurchaseContractDownload } from "~/purchase-contract/ui/PurchaseContractDownload";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { useMyVisitNavigation } from "./useMyVisitNavigation";

const gameRowClassName =
	"group grid grid-cols-[1fr_auto] items-center gap-8 border-t border-line px-4 py-8 text-foreground transition-colors hover:bg-accent/5 hover:text-accent data-[ui-disabled=true]:cursor-not-allowed data-[ui-disabled=true]:opacity-60";

function ProductContracts({
	contracts,
}: {
	readonly contracts: readonly PurchaseContractSummarySchema.Type[];
}) {
	if (contracts.length === 0) return null;
	return (
		<div
			className="-mt-4 flex flex-col items-end gap-3 px-4 pb-8 text-sm"
			data-ui="MyProfileProductContracts"
		>
			{contracts.map((contract) => (
				<PurchaseContractDownload
					key={contract.id}
					contract={contract}
					label={
						contract.license === "serakki" || contract.license === "serakki-mini"
							? "Download contract"
							: undefined
					}
				/>
			))}
		</div>
	);
}

/** Profile borrows the admitted identity and the same runtime-access projection as Hub. */
export function MyProfile({
	hasMini,
	hasSerakki,
	hasStudio,
	contracts,
}: {
	readonly hasMini: boolean;
	readonly hasSerakki: boolean;
	readonly hasStudio: boolean;
	readonly contracts: readonly PurchaseContractSummarySchema.Type[];
}) {
	const auth = useMyAuth();
	const navigation = useMyVisitNavigation();
	const miniContracts = contracts.filter(({ license }) => license === "serakki-mini");
	const serakkiContracts = contracts.filter(({ license }) => license !== "serakki-mini");
	return (
		<Canvas>
			<Scrollable
				as="main"
				className="flex size-full flex-col bg-[var(--ak-studio-background)] font-[Avenir_Next,Avenir,Segoe_UI,sans-serif]"
				data-ui="MyProfile"
			>
				{/* @PLAYTEST Remove this account-page banner when the phase closes. */}
				<PlaytestNotice />
				<div className="mx-auto flex w-264 shrink-0 flex-1 flex-col px-12 py-8">
					<header className="flex items-center justify-between border-b border-line pb-6">
						<Link
							className="text-xl font-bold tracking-[-0.055em] data-[ui-disabled=true]:cursor-not-allowed data-[ui-disabled=true]:opacity-60"
							data-action="return to hub"
							to="/my/hub"
							preload={false}
							{...readDataUiFn({
								dataUi: "MyProfileBack",
								state: {
									disabled: navigation.blocked,
								},
							})}
							onClick={(event) => {
								if (!navigation.readAdmittedFn()) event.preventDefault();
							}}
						>
							Serakki<span className="text-accent">.</span>
						</Link>
						<SignOutButton
							signOutFx={auth.signOutFx}
							appearance="plain"
						/>
					</header>
					<div className="mx-auto flex w-176 flex-1 flex-col justify-center py-16">
						<h1 className="text-5xl font-bold tracking-tight">
							Your <span className="italic text-accent">profile.</span>
						</h1>
						<div
							className="my-10 flex items-center gap-4"
							data-ui="MyAccount"
						>
							<div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent/10 text-accent">
								<Mail className="size-6" />
							</div>
							<div className="min-w-0">
								<p className="text-sm text-muted">Your email</p>
								<p className="mt-1 wrap-anywhere text-xl font-semibold">
									{auth.user.email}
								</p>
							</div>
						</div>
						<nav
							className="border-b border-line"
							data-ui="MyProfileGames"
						>
							<div>
								<Link
									className={gameRowClassName}
									data-action={hasMini ? "open mini home" : "get mini"}
									to={hasMini ? "/my/mini/home" : "/my/mini/claim"}
									preload={false}
									{...readDataUiFn({
										dataUi: "MyProfileGame",
										state: {
											disabled: navigation.blocked,
										},
									})}
									onClick={(event) => {
										if (!navigation.readAdmittedFn()) event.preventDefault();
									}}
								>
									<div>
										<h2 className="text-3xl font-bold tracking-[-0.055em]">
											Serakki{" "}
											<span className="italic text-accent transition-colors group-hover:text-foreground">
												Mini.
											</span>
										</h2>
										<p className="mt-2 text-base font-normal text-muted">
											{hasMini
												? "Your next discovery is waiting."
												: "Your welcome adventure, ready to claim."}
										</p>
									</div>
									<span className="flex items-center gap-4 text-base font-semibold text-accent">
										{hasMini ? "Explore Mini" : "Claim Mini"}
										<ArrowRight className="size-6 transition-transform group-hover:translate-x-1" />
									</span>
								</Link>
								<ProductContracts contracts={miniContracts} />
							</div>
							<div>
								<Link
									className={gameRowClassName}
									data-action={
										hasSerakki ? "open serakki home" : "discover serakki"
									}
									to={hasSerakki ? "/my/serakki/home" : "/my/serakki/claim"}
									preload={false}
									{...readDataUiFn({
										dataUi: "MyProfileGame",
										state: {
											disabled: navigation.blocked,
										},
									})}
									onClick={(event) => {
										if (!navigation.readAdmittedFn()) event.preventDefault();
									}}
								>
									<div>
										<h2 className="text-3xl font-bold tracking-[-0.055em]">
											Serakki
											<span className="text-accent transition-colors group-hover:text-foreground">
												.
											</span>
										</h2>
										<p className="mt-2 text-base font-normal text-muted">
											{hasSerakki
												? "Your worlds. Your rules."
												: "See what’s taking shape."}
										</p>
									</div>
									<span className="flex items-center gap-4 text-base font-semibold text-accent">
										{hasSerakki ? "Explore Serakki" : "Discover"}
										<ArrowRight className="size-6 transition-transform group-hover:translate-x-1" />
									</span>
								</Link>
								<ProductContracts contracts={serakkiContracts} />
							</div>
							{hasStudio ? (
								<Link
									className={gameRowClassName}
									data-action="open studio"
									to="/my/studio/home"
									preload={false}
									{...readDataUiFn({
										dataUi: "MyProfileGame",
										state: {
											disabled: navigation.blocked,
										},
									})}
									onClick={(event) => {
										if (!navigation.readAdmittedFn()) event.preventDefault();
									}}
								>
									<div>
										<h2 className="text-3xl font-bold tracking-[-0.055em]">
											Serakki{" "}
											<span className="italic text-accent transition-colors group-hover:text-foreground">
												Studio.
											</span>
										</h2>
										<p className="mt-2 text-base font-normal text-muted">
											Make something of your own.
										</p>
									</div>
									<span className="flex items-center gap-4 text-base font-semibold text-accent">
										Open Studio{" "}
										<ArrowRight className="size-6 transition-transform group-hover:translate-x-1" />
									</span>
								</Link>
							) : null}
						</nav>
						<MailSubscriptions auth={auth} />
					</div>
				</div>
			</Scrollable>
		</Canvas>
	);
}
