export const featureFn = (key: string, active = true) => ({
	id: `prodft_${key}`,
	object: "product_feature",
	entitlement_feature: {
		id: `feat_${key}`,
		object: "entitlements.feature",
		lookup_key: key,
		active,
	},
});

type Native = {
	readonly id: string;
} & Record<string, unknown>;

export const productFn = (id: string, metadata: Record<string, string> = {}): Native => ({
	id,
	object: "product",
	active: true,
	name: id,
	description: null,
	metadata: {
		environment: "dev",
		license: id,
		type: "premium",
		kind: "serapack",
		pack: id,
		...metadata,
	},
});

export const sessionFn = (id: string, overrides: Record<string, unknown> = {}): Native => ({
	id,
	object: "checkout.session",
	customer: "cus_owner",
	mode: "payment",
	status: "complete",
	payment_status: "no_payment_required",
	amount_total: 0,
	payment_intent: null,
	line_items: {
		object: "list",
		data: [],
		has_more: false,
	},
	...overrides,
});

export const paymentFn = (id: string, overrides: Record<string, unknown> = {}): Native => ({
	id,
	object: "payment_intent",
	customer: "cus_owner",
	status: "succeeded",
	latest_charge: {
		id: `ch_${id}`,
		object: "charge",
		customer: "cus_owner",
		paid: true,
		captured: true,
		amount: 2000,
		currency: "eur",
		amount_refunded: 0,
		disputed: false,
		status: "succeeded",
		...overrides,
	},
});

export const itemFn = (id: string, product: Native | string): Native => ({
	id,
	object: "item",
	quantity: 1,
	price: {
		product,
	},
});

/** One object per page makes the real HTTP cursor contract observable without a remote account. */
export const createFixtureFn = () => {
	const pages = new Map<string, readonly Native[]>();
	const objects = new Map<string, Native>();
	const requests: Request[] = [];
	const fetchFn: typeof fetch = async (input, init) => {
		const request = new Request(input, init);
		requests.push(request);
		const url = new URL(request.url);
		const values =
			pages.get(url.pathname) ??
			(/^\/v1\/products\/[^/]+\/features$/.test(url.pathname)
				? [
						featureFn(url.pathname.split("/")[3]!),
					]
				: undefined);
		if (values !== undefined) {
			if (url.pathname === "/v1/products") {
				const ids = [
					...url.searchParams,
				]
					.filter(([name]) => name.startsWith("ids["))
					.map(([, id]) => id);
				return Response.json({
					object: "list",
					data: values.filter((value) => ids.includes(value.id)),
					has_more: false,
				});
			}
			const cursor = url.searchParams.get("starting_after");
			const index =
				cursor === null ? 0 : values.findIndex((value) => value.id === cursor) + 1;
			return Response.json({
				object: "list",
				data: values.slice(index, index + 1).map((value) => {
					if (url.pathname !== "/v1/checkout/sessions") return value;
					const items = pages.get(`/v1/checkout/sessions/${value.id}/line_items`);
					return items === undefined
						? value
						: {
								...value,
								line_items: {
									object: "list",
									data: items.slice(0, 1),
									has_more: items.length > 1,
								},
							};
				}),
				has_more: index + 1 < values.length,
			});
		}
		const value = objects.get(url.pathname);
		if (value !== undefined) return Response.json(value);
		return Response.json(
			{
				error: "Unexpected fixture route",
			},
			{
				status: 404,
			},
		);
	};
	return {
		pages,
		objects,
		requests,
		fetchFn,
	};
};
