import { createHmac } from "node:crypto";
import type { ProductSchema } from "~/stripe/schema/ProductSchema";
import {
	featureFn,
	itemFn,
	productFn,
	sessionFn,
} from "../../fx/createStripeEntitlementSourceFx.test/fixture";

export const publicKey = "pk_test_fixture";
export const mini: ProductSchema.Type = {
	id: "prod_mini",
	license: "serakki-mini",
	stage: "released",
	kind: "application",
	pack: "serakki-mini",
	type: "public",
	name: "Serakki Mini",
	prices: [
		{
			id: "price_mini_eur",
			currency: "eur",
			amount: 0,
		},
		{
			id: "price_mini_usd",
			currency: "usd",
			amount: 0,
		},
	],
	discount: null,
};
export const serakki: ProductSchema.Type = {
	...mini,
	id: "prod_serakki",
	license: "serakki",
	pack: "serakki",
	type: "premium",
	name: "Serakki",
	prices: [
		{
			id: "price_serakki_eur",
			currency: "eur",
			amount: 2400,
		},
		{
			id: "price_serakki_usd",
			currency: "usd",
			amount: 2400,
		},
	],
	discount: {
		id: "coupon_early_birds",
		name: "Early Birds",
		percent: 75,
	},
};
export const secret = "whsec_fixture_private";

export const webhookRequestFn = ({
	type = "checkout.session.completed",
	customer = "cus_owner",
	timestamp = Math.floor(Date.now() / 1000),
	body,
	signature,
}: {
	readonly type?: string;
	readonly customer?: string;
	readonly timestamp?: number;
	readonly body?: string;
	readonly signature?: string;
} = {}) => {
	const raw =
		body ??
		JSON.stringify({
			id: "evt_same",
			object: "event",
			type,
			data: {
				object: {
					object: "checkout.session",
					mode: "payment",
					customer,
					payment_status: "unpaid",
				},
			},
		});
	const digest = createHmac("sha256", secret).update(`${timestamp}.${raw}`).digest("hex");
	return new Request("https://dev.serakki.test/api/stripe/webhook", {
		method: "POST",
		body: raw,
		headers: {
			"Stripe-Signature": signature ?? `t=${timestamp},v1=${"0".repeat(64)},v1=${digest}`,
		},
	});
};

export const createMiniStripeFixtureFn = () => {
	const requests: Request[] = [];
	const state = {
		completed: false,
		failed: false,
	};
	const product = productFn("prod_mini", {
		environment: "fixture",
		license: "serakki-mini",
		type: "public",
		kind: "application",
		pack: "serakki-mini",
	});
	const fetchFn: typeof fetch = async (input, init) => {
		const request = new Request(input, init);
		requests.push(request);
		const url = new URL(request.url);
		if (state.failed)
			return Response.json(
				{
					error: "fixture-private-stripe-key",
				},
				{
					status: 503,
					headers: {
						"Stripe-Should-Retry": "false",
					},
				},
			);
		if (request.method === "POST" && url.pathname === "/v1/checkout/sessions") {
			const fields = new URLSearchParams(await request.clone().text());
			return Response.json({
				id: "cs_mini",
				object: "checkout.session",
				customer: fields.get("customer"),
				mode: "payment",
				status: "open",
				amount_total: 0,
				amount_subtotal: 0,
				total_details: {
					amount_discount: 0,
				},
				currency: fields.get("currency"),
				ui_mode: fields.get("ui_mode"),
				managed_payments: {
					enabled: fields.get("managed_payments[enabled]") === "true",
				},
				client_secret: "cs_mini_secret_fixture",
			});
		}
		if (url.pathname === "/v1/checkout/sessions")
			return Response.json({
				object: "list",
				has_more: false,
				data:
					state.completed && url.searchParams.get("customer") === "cus_owner"
						? [
								sessionFn("cs_mini", {
									line_items: {
										object: "list",
										has_more: false,
										data: [
											itemFn("li_mini", "prod_mini"),
										],
									},
								}),
							]
						: [],
			});
		if (url.pathname === "/v1/products/prod_mini/features")
			return Response.json({
				object: "list",
				has_more: false,
				data: [
					featureFn("mini"),
					featureFn("desktop-mini"),
				],
			});
		if (url.pathname === "/v1/products")
			return Response.json({
				object: "list",
				has_more: false,
				data: [
					product,
				],
			});
		throw new Error(`Unexpected provider request ${url.pathname}`);
	};
	return {
		requests,
		state,
		fetchFn,
	};
};
