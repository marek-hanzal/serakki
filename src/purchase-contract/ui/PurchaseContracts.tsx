import { Download } from "lucide-react";
import { LinkButton } from "~/ui/ui/LinkButton";
import type { PurchaseContractSummarySchema } from "../schema/PurchaseContractSummarySchema";
import { usePurchaseContractDownloadController } from "./usePurchaseContractDownloadController";

interface PurchaseContractsProps {
	readonly contracts: readonly PurchaseContractSummarySchema.Type[];
	readonly welcome?: boolean;
}

function PurchaseContractDownload({
	contract,
}: {
	readonly contract: PurchaseContractSummarySchema.Type;
}) {
	const { pending, failed, downloadFn } = usePurchaseContractDownloadController({
		id: contract.id,
	});
	return (
		<div className="flex flex-col items-start gap-1">
			<LinkButton
				className="inline-flex items-center gap-2 font-semibold"
				data-action={`download purchase contract ${contract.id}`}
				disabled={pending}
				onClick={downloadFn}
			>
				<Download className="size-4 shrink-0" />
				{pending ? "Preparing download…" : `Download ${contract.name} contract`}
			</LinkButton>
			<p className="text-xs text-muted">
				{new Date(contract.at).toLocaleDateString("en-GB", {
					year: "numeric",
					month: "short",
					day: "numeric",
				})}
			</p>
			{failed ? (
				<p className="text-sm text-error">The download couldn’t start. Try again.</p>
			) : null}
		</div>
	);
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
