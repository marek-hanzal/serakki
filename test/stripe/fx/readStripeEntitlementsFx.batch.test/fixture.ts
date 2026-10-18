import {
	featureFn,
	itemFn,
	paymentFn,
	productFn,
	sessionFn,
} from "../createStripeEntitlementSourceFx.test/fixture";

/** Models Stripe list limits and truncated expansions for the same history before and after batching. */
export const createFixtureFn = ({
	purchases,
	products: count = 1,
	items: itemCount = 1,
	inline = 10,
}: {
	readonly purchases: number;
	readonly products?: number;
	readonly items?: number;
	readonly inline?: number;
}) => {
	const products = Array.from(
		{
			length: count,
		},
		(_, index) => productFn(`prod_${index}`),
	);
	const sessions = Array.from(
		{
			length: purchases,
		},
		(_, index) =>
			sessionFn(`cs_${index}`, {
				payment_status: "paid",
				amount_total: 2000,
				payment_intent: paymentFn(`pi_${index}`),
			}),
	);
	const items = new Map(
		sessions.map((session, purchase) => [
			session.id,
			Array.from(
				{
					length: itemCount,
				},
				(_, index) => ({
					id: `li_${purchase}_${index}`,
					quantity: 1,
					price: {
						product: `prod_${(purchase * itemCount + index) % count}`,
					},
				}),
			),
		]),
	);
	const features = new Map(
		products.map((product) => [
			product.id,
			[
				featureFn(product.id),
			],
		]),
	);
	const requests: Request[] = [];
	const fetchFn: typeof fetch = async (input, init) => {
		const request = new Request(input, init);
		requests.push(request);
		const url = new URL(request.url);
		const expansions = [
			...url.searchParams,
		].filter(([name]) => name.startsWith("expand["));
		const cursor = url.searchParams.get("starting_after");
		const limit = Number(url.searchParams.get("limit") ?? 10);
		const pageFn = <
			A extends {
				readonly id: string;
			},
		>(
			values: readonly A[],
		) => {
			const start =
				cursor === null ? 0 : values.findIndex((value) => value.id === cursor) + 1;
			return {
				object: "list",
				data: values.slice(start, start + limit),
				has_more: start + limit < values.length,
			};
		};
		if (url.pathname === "/v1/checkout/sessions") {
			const page = pageFn(sessions);
			return Response.json({
				...page,
				data: page.data.map((session) => {
					if (!expansions.some(([, value]) => value === "data.line_items"))
						return session;
					const values = items.get(session.id) ?? [];
					return {
						...session,
						line_items: {
							object: "list",
							data: values.slice(0, inline),
							has_more: values.length > inline,
						},
					};
				}),
			});
		}
		if (/^\/v1\/products\/[^/]+\/features$/.test(url.pathname))
			return Response.json(pageFn(features.get(url.pathname.split("/")[3]!) ?? []));
		if (url.pathname === "/v1/products") {
			const ids = [
				...url.searchParams,
			]
				.filter(([name]) => name.startsWith("ids["))
				.map(([, id]) => id);
			return Response.json(pageFn(products.filter((product) => ids.includes(product.id))));
		}
		for (const session of sessions) {
			if (url.pathname !== `/v1/checkout/sessions/${session.id}/line_items`) continue;
			const page = pageFn(items.get(session.id) ?? []);
			return Response.json({
				...page,
				data: page.data.map((item) =>
					itemFn(
						item.id,
						expansions.some(([, value]) => value === "data.price.product")
							? (products.find((product) => product.id === item.price.product) ??
									item.price.product)
							: item.price.product,
					),
				),
			});
		}
		return new Response("Unexpected fixture route", {
			status: 404,
		});
	};
	return {
		features,
		products,
		sessions,
		items,
		requests,
		fetchFn,
	};
};
