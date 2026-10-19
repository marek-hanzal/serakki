import { BookOpen, Gamepad2, Gem, Globe2, UsersRound } from "lucide-react";
import { EditorSectionPage } from "~/authoring-shell/ui/EditorSectionPage";
import { EditorSectionNavigation } from "~/authoring-shell/ui/EditorSectionNavigation";
import { EditorSectionBar } from "~/authoring-shell/ui/EditorSectionBar";
import { sectionLinkClassName } from "~/ui/constant/SectionLinkClassName";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { ArtworkCard } from "~/ui/ui/ArtworkCard";
import { LinkButton } from "~/ui/ui/LinkButton";
import { PrimaryButtonLink } from "~/ui/ui/Button";
import { Status } from "~/ui/ui/Status";
import { match, P } from "ts-pattern";
import { useMyCatalogController } from "./useMyCatalogController";
import { Checkout } from "./Checkout";
import { canCheckoutFn } from "~/stripe/fn/canCheckoutFn";

const channels = [
	{
		value: "my",
		label: "My",
		icon: Gamepad2,
	},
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
	const { games, errors } = controller;
	return (
		<EditorSectionPage
			contentClassName="data-[ui-content-mode=scroll]:pb-3"
			header={
				<EditorSectionNavigation
					title={<h1 className="text-base font-semibold">Serapacks</h1>}
					action={
						<LinkButton
							data-action="refresh game catalog"
							disabled={controller.refreshing}
							onClick={controller.retryFn}
						>
							Refresh
						</LinkButton>
					}
				/>
			}
			secondaryNavigation={
				<EditorSectionBar>
					{channels.map(({ value, label, icon: Icon }) => (
						<LinkButton
							data-action={`show ${value} games`}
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
				{controller.refreshFailed ? (
					<p className="mb-3 text-error">
						Your entitlements couldn’t be refreshed. Please try again.
					</p>
				) : null}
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
							data-action="retry loading game catalog"
							disabled={controller.refreshing}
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
						icon={BookOpen}
						size="large"
						variant="flat"
						title={
							controller.channel === "my"
								? "No Serapacks to show"
								: "No games to show"
						}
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
						{games.map(({ product, pack, owned, entitlement, playable }) => (
							<ArtworkCard
								key={
									product?.id ??
									entitlement?.product ??
									`${pack?.catalogUrl}\0${pack?.projectId}`
								}
								data-ui-product-id={product?.id ?? entitlement?.product}
								data-ui-catalog-url={pack?.catalogUrl}
								data-ui-project-id={pack?.projectId}
								label={product?.name ?? pack?.title ?? entitlement?.code ?? ""}
								details={match({
									playable,
									pack,
									product,
									owned,
								})
									.with(
										{
											playable: true,
											pack: P.nonNullable,
										},
										({ pack }) => (
											<PrimaryButtonLink
												data-action={`play serapack ${pack.projectId}`}
												to="/my/game/$packageId/board"
												params={{
													packageId: pack.projectId,
												}}
												search={{}}
												preload={false}
											>
												Play
											</PrimaryButtonLink>
										),
									)
									.with(
										{
											product: P.nonNullable,
											owned: false,
										},
										({ product }) =>
											product.prices.length > 0 ||
											!canCheckoutFn(product.stage) ? (
												<Checkout
													catalog={props.catalog}
													product={product}
												/>
											) : undefined,
									)
									.otherwise(() => undefined)}
								description={
									<span className="block">
										{product === undefined && entitlement !== undefined
											? "Catalog details are unavailable."
											: product?.description}
										{pack === undefined ? null : (
											<span className="block">{pack.version}</span>
										)}
										{product === undefined &&
										entitlement === undefined ? null : (
											<span
												className="block"
												data-ui="MyProductOwnership"
											>
												{match(owned)
													.with(true, () => "Owned")
													.with(false, () => "Not owned")
													.with(undefined, () => "Ownership unavailable")
													.exhaustive()}
											</span>
										)}
									</span>
								}
								artwork={
									<span className="relative grid aspect-square w-66 max-w-full place-items-center">
										{pack?.coverUrl === undefined ? (
											<Gamepad2 className="size-12 text-subtle" />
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
