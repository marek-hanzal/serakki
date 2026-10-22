import { Download } from "lucide-react";
import { LinkButton } from "~/ui/ui/LinkButton";
import type { PurchaseContractSummarySchema } from "../schema/PurchaseContractSummarySchema";
import { usePurchaseContractDownloadController } from "./usePurchaseContractDownloadController";

/** A purchase document keeps its original identity and account-bound download owner in every placement. */
export function PurchaseContractDownload({
	contract,
	label,
}: {
	readonly contract: PurchaseContractSummarySchema.Type;
	readonly label?: string;
}) {
	const { pending, failed, downloadFn } = usePurchaseContractDownloadController({
		id: contract.id,
	});
	return (
		<div
			className="flex flex-col items-start gap-1"
			data-ui="PurchaseContractDownload"
		>
			<LinkButton
				className="inline-flex items-center gap-2 font-semibold"
				data-action={`download purchase contract ${contract.id}`}
				disabled={pending}
				onClick={downloadFn}
			>
				<Download className="size-4 shrink-0" />
				{pending ? "Preparing download…" : (label ?? `Download ${contract.name} contract`)}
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
