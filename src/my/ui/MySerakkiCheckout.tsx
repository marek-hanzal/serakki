import { ArrowLeft } from "lucide-react";
import { useAtomSuspense } from "@effect/atom-react";
import type { Effect } from "effect";
import type { EntitlementError } from "~/entitlement/error/EntitlementError";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { MyCatalogAtom } from "../atom/MyCatalogAtom";
import type { MyCatalog } from "../service/MyCatalog";
import { MyGameLayout } from "./MyGameLayout";
import { Checkout } from "./Checkout";
import { CheckoutPayment } from "./CheckoutPayment";
import { useMyVisitNavigation } from "./useMyVisitNavigation";

function CheckoutIntroduction() {
	return (
		<header className="mb-5">
			<h1 className="text-5xl font-bold tracking-tight">
				Your next <span className="italic text-accent">world.</span>
			</h1>
			<p className="mt-5 text-lg leading-relaxed text-muted">
				Serakki Game, its base Serapack and desktop Studio.
			</p>
		</header>
	);
}

function PurchaseInfo({ navigation }: { readonly navigation: useMyVisitNavigation.Output }) {
	return (
		<div
			className="mt-5 space-y-3 border-t border-line pt-6 text-sm leading-relaxed text-muted"
			data-ui="CheckoutPurchaseInfo"
		>
			<p>
				Your purchase covers the desktop Serakki Game, included Studio and the content
				listed in this offer. Browser play and cloud storage are supplementary services at
				no additional fee.
			</p>
			<p>
				Stripe and Link handle the final tax, payment, receipts and payment refund requests
				under their applicable terms. Your statutory rights remain unchanged.
			</p>
			<p>
				<LinkButtonLink
					to="/legal/terms"
					data-action="read checkout terms"
					className="font-normal text-accent underline decoration-current underline-offset-auto hover:text-accent"
					disabled={navigation.blocked}
					onClick={(event) => {
						if (!navigation.readAdmittedFn()) event.preventDefault();
					}}
				>
					Terms of Service
				</LinkButtonLink>
				{" · "}
				<LinkButtonLink
					to="/legal/license"
					data-action="read checkout license"
					className="font-normal text-accent underline decoration-current underline-offset-auto hover:text-accent"
					disabled={navigation.blocked}
					onClick={(event) => {
						if (!navigation.readAdmittedFn()) event.preventDefault();
					}}
				>
					EULA
				</LinkButtonLink>
			</p>
		</div>
	);
}

function Offer({
	catalog,
	navigation,
	onCompleteFx,
	onConfirmedFx,
}: {
	readonly catalog: MyCatalog;
	readonly navigation: useMyVisitNavigation.Output;
	readonly onCompleteFx: Effect.Effect<void, EntitlementError>;
	readonly onConfirmedFx: Effect.Effect<void>;
}) {
	const result = useAtomSuspense(MyCatalogAtom(catalog), {
		includeFailure: true,
	});
	if (result._tag === "Failure") throw result.cause;
	const products = result.value.products;
	const product =
		products._tag === "Success"
			? products.success.find(({ license }) => license === "serakki")
			: undefined;
	if (product === undefined)
		return (
			<div className="mx-auto grid max-w-192 gap-4 text-muted">
				<CheckoutIntroduction />
				<p>The offer couldn’t be loaded. Reload to try again.</p>
				<LinkButtonLink
					to="/my/serakki/checkout"
					reloadDocument
					data-action="reload checkout"
					disabled={navigation.blocked}
					onClick={(event) => {
						if (!navigation.readAdmittedFn()) event.preventDefault();
					}}
				>
					Reload checkout
				</LinkButtonLink>
				<PurchaseInfo navigation={navigation} />
			</div>
		);
	return (
		<Checkout
			introduction={<CheckoutIntroduction />}
			details={<PurchaseInfo navigation={navigation} />}
			catalog={catalog}
			product={product}
			onCompleteFx={onCompleteFx}
			onConfirmedFx={onConfirmedFx}
		/>
	);
}

/** Returning from Stripe only reconciles; the page never treats a return marker as payment evidence. */
export function MySerakkiCheckout({
	catalog,
	reconcile,
	onCompleteFx,
	onConfirmedFx,
}: {
	readonly catalog: MyCatalog;
	readonly reconcile: boolean;
	readonly onCompleteFx: Effect.Effect<void, EntitlementError>;
	readonly onConfirmedFx: Effect.Effect<void>;
}) {
	const navigation = useMyVisitNavigation();
	return (
		<MyGameLayout
			edition="serakki"
			contentClassName="block py-12"
			back={
				<LinkButtonLink
					to="/my/serakki/claim"
					preload={false}
					data-action="return to serakki offer"
					className="inline-flex items-center gap-2 justify-self-start text-sm"
					disabled={navigation.blocked}
					onClick={(event) => {
						if (!navigation.readAdmittedFn()) event.preventDefault();
					}}
				>
					<ArrowLeft className="size-4" /> Serakki
				</LinkButtonLink>
			}
		>
			<section
				data-ui="MySerakkiCheckout"
				className="w-full"
			>
				{reconcile ? (
					<div className="mx-auto grid max-w-192 gap-5">
						<CheckoutIntroduction />
						<CheckoutPayment
							catalog={catalog}
							license="serakki"
							free={false}
							initialCommand="refresh"
							onCompleteFx={onCompleteFx}
						/>
						<PurchaseInfo navigation={navigation} />
					</div>
				) : (
					<Offer
						catalog={catalog}
						navigation={navigation}
						onCompleteFx={onCompleteFx}
						onConfirmedFx={onConfirmedFx}
					/>
				)}
			</section>
		</MyGameLayout>
	);
}
