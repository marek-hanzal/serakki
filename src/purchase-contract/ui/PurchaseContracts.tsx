import type { PurchaseContractSummarySchema } from "../schema/PurchaseContractSummarySchema";
import { PurchaseContractDownload } from "./PurchaseContractDownload";

interface PurchaseContractsProps {
	readonly contracts: readonly PurchaseContractSummarySchema.Type[];
	readonly welcome?: boolean;
}

/** Immutable purchase documents stay visible independently of current gameplay access. */
export function PurchaseContracts({ contracts, welcome = false }: PurchaseContractsProps) {
	if (contracts.length === 0) return null;
	return (
		<section
			className="my-8 rounded-2xl border border-line bg-accent/5 p-6"
			data-ui="PurchaseContracts"
		>
			<h2 className="text-xl font-bold tracking-tight">Purchase confirmation and contract</h2>
			<p className="mt-2 text-sm leading-relaxed text-muted">
				{welcome
					? "Your document is ready to download and is also stored in your profile."
					: "Download the original confirmation and contract for each purchase."}
			</p>
			<div className="mt-4 flex flex-col gap-4">
				{contracts.map((contract) => (
					<PurchaseContractDownload
						key={contract.id}
						contract={contract}
					/>
				))}
			</div>
		</section>
	);
}
