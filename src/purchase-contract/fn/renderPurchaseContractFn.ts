import type { PurchaseContractDraftSchema } from "../schema/PurchaseContractDraftSchema";
import type { PurchaseContractOrderSchema } from "../schema/PurchaseContractOrderSchema";

const escapeHtmlFn = (value: string): string =>
	value.replace(
		/[&<>"']/g,
		(character) =>
			({
				"&": "&amp;",
				"<": "&lt;",
				">": "&gt;",
				'"': "&quot;",
				"'": "&#39;",
			})[character] ?? character,
	);

/** One self-contained downloadable document; no scripts, remote assets or mutable policy links. */
export const renderPurchaseContractFn = (
	draft: PurchaseContractDraftSchema.Type,
	order: PurchaseContractOrderSchema.Type,
	documents: {
		readonly terms: string;
		readonly license: string;
		readonly playtest: string;
	},
): string => {
	const amountFn = (amount: number): string =>
		`${order.currency.toUpperCase()} ${(amount / 100).toFixed(2)}`;
	const title = `${draft.name} — purchase confirmation and contract`;
	const scope =
		draft.license === "serakki-mini"
			? "Serakki Mini desktop game and its included Mini adventure. Browser play and cloud saves, where offered, are supplementary functions without an additional charge."
			: "The Serakki desktop game, included Studio and base Serakki content, including the Mini adventure. Future separately sold DLC is not included. Browser play, cloud saves and hosted Studio storage, where offered, are supplementary functions without an additional charge.";
	const consent =
		order.total === 0
			? "This is a free claim. No early-supply waiver was requested or recorded for this order."
			: `Before opening Stripe, your checkout request expressly confirmed this exact checkbox text. The acknowledgment and its text hash were recorded in the Stripe order metadata:\n\n${draft.consent ?? ""}\n\nThis does not limit any broader refund or cooling-off rights provided by Stripe or Link, nor rights concerning defective or misdescribed content. Delivery evidence is recorded separately when you acquire a Serapack or request a desktop download.`;
	const sections = [
		[
			"Purchase",
			`Buyer: ${order.email}\nOrder reference: ${order.id}\nCheckout created: ${new Date(order.at * 1000).toISOString()}\nProduct: ${draft.name}\n${draft.description}\n\nRegular amount: ${amountFn(order.subtotal)}\nDiscount${draft.promotion ? ` (${draft.promotion})` : ""}: ${amountFn(order.discount)}\nTax: ${amountFn(order.tax)}\nTotal paid: ${amountFn(order.total)}\n\nThis is a one-time acquisition, not an automatically renewing subscription. Payment, receipts and payment refund requests are handled by Stripe/Link under their applicable purchase terms. This document supplements their payment documents; it is not a tax invoice.`,
		],
		[
			"Licensor and licensed scope",
			`Marek Hanzal, sole trader, IČO 87911418, VAT ID CZ9012100042. Registered address: Severní 1175, 363 01 Ostrov, Czechia. Contact: support@serakki.dev. I provide the software/content licence and supplementary hosted functions. For paid Managed Payments orders, the merchant of record is identified in your transaction-specific Stripe/Link purchase documents and terms.\n\n${scope}\n\n${order.total === 0 ? "For the announced free playtest, the Playtest Terms below govern its scope and duration." : "The software/content licence has no automatic time expiry, subject to the termination conditions in the attached EULA and mandatory law. Supplementary hosting is not promised for the lifetime of that licence."}`,
		],
		[
			"System requirements",
			"Windows 10 or newer, x64. macOS 13 Ventura or newer, Apple Silicon. Ubuntu is tested; use a release supported by both Chromium and the distribution vendor. Other Linux distributions have not been tested. Graphics require WebGL or WebGPU, hardware acceleration enabled and up-to-date drivers. Larger Serapacks and Studio projects can be more demanding. Browser functions require an internet connection; downloaded desktop play can operate offline.",
		],
		[
			"Immediate supply and withdrawal",
			consent,
		],
		...(order.total > 0
			? [
					[
						"Withdrawal instructions and optional model form",
						`For EU/UK consumers, the applicable Sold through Link terms provide a 14-day cooling-off period from access to or delivery of the purchased product. To exercise that Link right, contact Link support at https://support.link.com/topics/sold-through-link, identify this order and state that your request is based on the cooling-off period. That broader policy takes precedence over a more restrictive merchant policy.\n\nYou can also contact support@serakki.dev about applicable statutory withdrawal rights and product complaints. Where a statutory withdrawal right remains, notify your decision within its applicable period; you do not need to give a reason or use a particular form. This confirmation and the immediate-supply acknowledgment do not remove rights concerning defective content. If you cannot access your account, request an original copy of this contract from support@serakki.dev.\n\nOptional model withdrawal form:\nTo: Marek Hanzal, Severní 1175, 363 01 Ostrov, Czechia; support@serakki.dev\nI hereby give notice that I withdraw from my contract for the following digital content: ${draft.name}.\nOrder reference: ${order.id}\nOrdered on: [date]\nConsumer name: [name]\nConsumer address: [address]\nDate: [date]\nSignature: [only if sent on paper]`,
					],
				]
			: []),
		[
			"Terms of Service — copy supplied for this acquisition",
			documents.terms,
		],
		[
			"End User License Agreement — copy supplied for this acquisition",
			documents.license,
		],
		...(order.total === 0
			? [
					[
						"Playtest Terms",
						documents.playtest,
					],
				]
			: []),
	];
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtmlFn(title)}</title><style>body{max-width:850px;margin:40px auto;padding:0 24px;color:#201b24;font:16px/1.6 system-ui,sans-serif}h1{line-height:1.2}h2{margin-top:2em}pre{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere}section{break-inside:auto}@media print{body{margin:0;max-width:none}}</style></head><body><h1>${escapeHtmlFn(title)}</h1><p>Keep this document for your records. It is the unchanged copy stored for this order; later changes to public policies do not replace it.</p>${sections.map(([heading, text]) => `<section><h2>${escapeHtmlFn(heading ?? "")}</h2><pre>${escapeHtmlFn(text ?? "")}</pre></section>`).join("")}<p>Legal document bundle SHA-256: ${escapeHtmlFn(order.documents)}</p></body></html>`;
};
