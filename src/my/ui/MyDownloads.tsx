import { useAtomSuspense } from "@effect/atom-react";
import { CircleCheck, Download, Gamepad2, LockKeyhole, Sparkles } from "lucide-react";
import { match, P } from "ts-pattern";
import { DesktopDownloadButton } from "~/desktop-download/ui/DesktopDownloadButton";
import { EditorSectionPage } from "~/authoring-shell/ui/EditorSectionPage";
import { EditorSectionNavigation } from "~/authoring-shell/ui/EditorSectionNavigation";
import { readDesktopDownloadPlatformsFn } from "~/desktop-download/fn/readDesktopDownloadPlatformsFn";
import { LinuxGlyph } from "~/site-download/ui/LinuxGlyph";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import type { MyCatalog } from "../service/MyCatalog";
import { MyCatalogAtom } from "../atom/MyCatalogAtom";
import { Checkout } from "./Checkout";

/** Cached grants affect presentation only; each button independently admits current server grants. */
export const MyDownloads = ({ catalog }: { readonly catalog: MyCatalog }) => {
	const result = useAtomSuspense(MyCatalogAtom(catalog), {
		includeFailure: true,
	});
	if (result._tag === "Failure") throw result.cause;
	const { products, entitlements } = result.value;
	return (
		<EditorSectionPage
			header={
				<EditorSectionNavigation
					title={<h1 className="text-base font-semibold">Downloads</h1>}
				/>
			}
		>
			<div
				className="grid max-w-320 gap-5 p-6"
				data-ui="MyDownloads"
			>
				{(
					[
						"mini",
						"serakki",
					] as const
				).map((edition) => {
					const mini = edition === "mini";
					const granted =
						entitlements._tag === "Success" &&
						entitlements.success.some(
							(grant) => grant.feature === `desktop-${edition}`,
						);
					const product =
						products._tag === "Success"
							? products.success.find(
									(offer) =>
										offer.license === (mini ? "serakki-mini" : "serakki"),
								)
							: undefined;
					const owned =
						product !== undefined &&
						entitlements._tag === "Success" &&
						entitlements.success.some((grant) => grant.product === product.id);
					const notice = match({
						granted,
						unavailable: entitlements._tag === "Failure",
						owned,
						product,
					})
						.with(
							{
								granted: true,
							},
							() => (
								<span className="inline-flex items-center gap-2 text-xs font-medium text-accent">
									<CircleCheck className="size-4" />
									Ready to download
								</span>
							),
						)
						.with(
							{
								unavailable: true,
							},
							() => (
								<p className="text-xs leading-relaxed text-error">
									Your download access couldn’t be verified. Reload to try again.
								</p>
							),
						)
						.with(
							{
								owned: true,
							},
							() => (
								<p className="text-xs leading-relaxed text-muted">
									You own this product, but desktop downloads are not available
									for your account.
								</p>
							),
						)
						.with(
							{
								product: P.nonNullable,
							},
							({ product }) => (
								<Checkout
									catalog={catalog}
									product={product}
								/>
							),
						)
						.otherwise(() => (
							<p className="text-xs leading-relaxed text-muted">
								This edition is not available for your account.
							</p>
						));
					const Icon = mini ? Gamepad2 : Sparkles;
					return (
						<section
							key={edition}
							className="grid grid-cols-[13rem_minmax(0,1fr)] gap-7 rounded-2xl border border-line bg-surface/45 p-6"
							{...readDataUiFn({
								dataUi: "MyDownloadEdition",
								state: {
									edition,
									available: granted,
								},
							})}
						>
							<div className="flex flex-col items-start">
								<div className="mb-4 flex items-center gap-3">
									<span className="grid size-11 place-items-center rounded-xl bg-accent/10 text-accent">
										<Icon className="size-6" />
									</span>
									<span className="text-[0.625rem] font-bold uppercase tracking-widest text-muted">
										{mini ? "The little world" : "The full experience"}
									</span>
								</div>
								<h2 className="text-2xl font-bold tracking-tight">
									{mini ? "Serakki Mini" : "Serakki"}
								</h2>
								<p className="mt-2 text-xs leading-relaxed text-muted">
									{mini
										? "Your compact world of discoveries, ready to play offline."
										: "The full game and Studio. Your worlds, on your computer."}
								</p>
								<div className="mt-5">{notice}</div>
							</div>
							<div className="grid grid-cols-3 content-start gap-3">
								{readDesktopDownloadPlatformsFn(edition).map((platform) => (
									<div
										key={platform.id}
										className="grid content-start gap-3"
									>
										<div id={platform.file}>
											<DesktopDownloadButton
												file={platform.file}
												disabled={!granted}
												variant="card"
												className="group block min-h-40 w-full rounded-xl rounded-br-3xl border border-line-strong bg-surface-raised/75 p-4 text-left shadow-sm hover:border-accent/50 hover:bg-accent/8 disabled:opacity-45"
											>
												<span className="flex items-center justify-between">
													<span className="grid size-10 place-items-center font-mono text-4xl leading-none text-accent">
														{platform.id === "linux" ? (
															<LinuxGlyph className="size-8 fill-current" />
														) : (
															platform.glyph
														)}
													</span>
													{granted ? (
														<Download className="size-5 text-accent" />
													) : (
														<LockKeyhole className="size-5 text-subtle" />
													)}
												</span>
												<span className="mt-6 block text-lg font-bold">
													{platform.name}
												</span>
												<span className="mt-1 block text-xs font-normal text-muted">
													{platform.format}
												</span>
											</DesktopDownloadButton>
										</div>
										<div
											id={platform.alternativeFile}
											className="px-2 text-xs"
										>
											<DesktopDownloadButton
												file={platform.alternativeFile}
												disabled={!granted}
												className="text-xs text-muted hover:text-accent"
											>
												{platform.alternativeLabel}
											</DesktopDownloadButton>
										</div>
									</div>
								))}
							</div>
						</section>
					);
				})}
			</div>
		</EditorSectionPage>
	);
};
