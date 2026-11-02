/** Exact authored role occurrence; parallel edges and unavailable operations remain discoverable. */
export interface GraphOperationParticipant {
	readonly operationId: string;
	readonly nodeId: string;
	readonly edgeId?: string;
	readonly role: "owner" | "source" | "target" | "input" | "output" | "reference";
}
