/**
 * Synchronous, read-only query of one visible Board actor on the exact live canvas.
 *
 * Only current canonical actors with ready visuals answer; retained departures never do. A supplied
 * `itemId` pins that identity and a miss never switches to a duplicate. The reply grants no click
 * admission and the listener retires with the reconciler.
 */
export const LocateEvent = "locate";
