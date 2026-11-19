/** Traversal entry into an operation; no claim about availability or consumption. */
export interface GraphOperationSource {
	readonly node: string;
	readonly role: "owner" | "source" | "input" | "target";
}
