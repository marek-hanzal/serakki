import { BookOpen, Gamepad2, Gem, Globe2, LoaderCircle, UsersRound, Wrench } from "lucide-react";
import { EditorSectionPage } from "~/authoring-shell/ui/EditorSectionPage";
import { EditorSectionNavigation } from "~/authoring-shell/ui/EditorSectionNavigation";
import { EditorSectionBar } from "~/authoring-shell/ui/EditorSectionBar";
import { sectionLinkClassName } from "~/ui/constant/SectionLinkClassName";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { ArtworkCard } from "~/ui/ui/ArtworkCard";
import { LinkButton } from "~/ui/ui/LinkButton";
import { Status } from "~/ui/ui/Status";
import { match } from "ts-pattern";
import { useMyCatalogController } from "./useMyCatalogController";

const channels = [
	{
		value: "premium",
		label: "Premium",
		icon: Gem,
	},
	{
		value: "public",
		label: "Free",
		icon: Globe2,
	},
	{
		value: "community",
		label: "Community",
		icon: UsersRound,
	},
] as const;

/** Stripe owns the offer and purchase; storage contributes playable content metadata. */
export const MyCatalog = (props: useMyCatalogController.Props) => {
	const controller = useMyCatalogController(props);
	const { games, errors, loading } = controller;
	return (
		<EditorSectionPage
			contentClassName="data-[ui-content-mode=scroll]:pb-3"
			header={
				<EditorSectionNavigation
					title={<h1 className="text-base font-semibold">Game catalog</h1>}
					action={<LinkButton onClick={controller.retryFn}>Refresh</LinkButton>}
				/>
			}
			secondaryNavigation={
				<EditorSectionBar>
					{channels.map(({ value, label, icon: Icon }) => (
						<LinkButton
							key={value}
							className={`${sectionLinkClassName} gap-1.5`}
							onClick={() => controller.onChannelChangeFn(value)}
							{...readDataUiFn({
								dataUi: "MyCatalogTab",
								state: {
									selected: controller.channel === value,
									channel: value,
								},
							})}
						>
							<Icon className="size-4 shrink-0" />
							{label}
						</LinkButton>
					))}
				</EditorSectionBar>
			}
		>
			<div data-ui="MyGameCatalog">
				{controller.commerce !== "error" || controller.channel === "community" ? null : (
					<p
						className="mb-3 text-error"
						data-ui="MyProductError"
					>
						The product catalog couldn’t be loaded. Refresh to try again.
					</p>
				)}
				{controller.ownership !== "error" ? null : (
					<p
						className="mb-3 text-error"
						data-ui="MyLicenseError"
					>
						Your licenses couldn’t be verified. Refresh to try again.
					</p>
				)}
				{errors.length === 0 ? null : (
					<div
						className="mb-3 rounded-xl border border-error-border bg-error-surface p-3 text-sm"
						data-ui="MyCatalogError"
					>
						<p>
							Some collections couldn’t be loaded. The available games are shown
							below.
						</p>
						<ul className="my-2 text-muted">
							{errors.map((source) => (
								<li key={source.url}>{source.url}</li>
							))}
						</ul>
						<LinkButton
							onClick={controller.retryFn}
							data-ui="MyCatalogRetry"
						>
							Try again
						</LinkButton>
					</div>
				)}
				{games.length === 0 ? (
					<Status
						dataUi="MyCatalogStatus"
						icon={loading ? LoaderCircle : BookOpen}
						iconSpin={loading}
						size="large"
						variant="flat"
						title={loading ? "Loading games…" : "No games to show"}
						description={
							errors.length > 0
								? "Refresh the catalog to retry the unavailable collections."
								: undefined
						}
					/>
				) : (
					<div
						className="grid grid-cols-3 gap-3"
						data-ui="MyCatalogGrid"
					>
						{games.map(({ product, pack, owned }) => (
							<ArtworkCard
								key={product?.id ?? `${pack?.catalogUrl}\0${pack?.projectId}`}
								data-ui-product-id={product?.id}
								data-ui-catalog-url={pack?.catalogUrl}
								data-ui-project-id={pack?.projectId}
								label={product?.name ?? pack?.title ?? ""}
								description={
									<span className="block">
										{product?.description}
										{pack === undefined ? null : (
											<span className="block">{pack.version}</span>
										)}
										{product?.kind !== "serapack" ? null : (
											<span
												className="block"
												data-ui="MyProductOwnership"
											>
												{match(owned)
													.with(true, () => "Owned")
													.with(false, () => "Not owned")
													.with(undefined, () =>
														controller.ownership === "loading"
															? "Checking ownership…"
															: "Ownership unavailable",
													)
													.exhaustive()}
											</span>
										)}
									</span>
								}
								artwork={
									<span className="relative grid aspect-square w-66 max-w-full place-items-center">
										{pack?.coverUrl === undefined ? (
											match(product?.kind)
												.with("service", () => (
													<Wrench className="size-12 text-subtle" />
												))
												.otherwise(() => (
													<Gamepad2 className="size-12 text-subtle" />
												))
										) : (
											<img
												src={pack.coverUrl}
												alt=""
												className="absolute inset-0 size-full object-contain"
												draggable={false}
												loading="lazy"
											/>
										)}
									</span>
								}
							/>
						))}
					</div>
				)}
			</div>
		</EditorSectionPage>
	);
};
