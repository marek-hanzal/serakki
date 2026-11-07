# Order

**Order immediately starts one exact Production recipe on one ready Item.** It uses the same atomic start as a manual click. A refused attempt leaves no pending request.

## Choose the action

In a recipe, add **Outcomes → Direct outcomes → Order**:

| Field | Meaning |
| --- | --- |
| **Target → Self** | Start work on this branch's actual Item. |
| **Target → Selected Item** | Find a Board instance of the chosen Item in **Search area**. |
| **Production Line** | Select an exact timed Line independently of Default or its interface. |

The recipient must be idle, satisfy its Production Available and have every material and Counter input ready. Success pays the complete recipe atomically and captures its fixed duration. Groups cannot select a shared Production action.

## Grow from manual work to automation

Start with one manual Production click per run. Later, let a physical ticket request work through an Interval and Order. A ticket's **Units** Counter can pay for several starts, with its own Reaction removing it at zero. Finally, give the factory an Interval with **Order → Self**, enabled by an automation module.

[Build all three stages with a sawmill and Plank orders.](examples/production-orders.md)

## Dispatch tickets to a machine

Create **Ticket** and **Machine** Items and a **Workshop** Space. Give Machine a Production named **Make plank** with its own inputs and results.

1. On **Ticket**, choose **Behavior → Interval → Create interval** and set **Period (mm:ss) → 1**.
2. Open **View outcomes → Create outcome → Order**. Set **Target → Selected Item → Machine**, **Search area → Any**, and **Production Line → Make plank**.
3. Use **Create outcome → Remove** after Order, so a successful start consumes this exact Ticket.
4. Save Ticket and place a Ticket and Machine on Workshop's Board.

Each successful pulse starts one Job and removes its ticket in the same atomic attempt. A busy machine or missing inputs leaves the ticket intact; a later pulse searches again. Multiple tickets compete through ordinary complete input payment.

A factory can instead own an Interval with **Order → Self**. For a ticket carrying a Units Counter, a query Counter input on the recipe can pay one unit from one eligible nearby ticket. The ticket's own zero-Units Reaction can remove it. Counter input payment is exact and rolls back when the owning attempt fails. A query Counter Outcome changes every matching target and saturates at its bounds; it is not the same single-payer payment policy.

A persistent automation marker may gate the factory Interval without being consumed. A Reaction fires once per observed false-to-true activation; a continuously true marker does not by itself repeat successful work.

## How a recipient is chosen

Order tries captured candidates nearest first by horizontal plus vertical distance, then in stable Board order. Busy work, failed Production Available or incomplete inputs make it try another candidate. It stops at the first successful start. **Visible** is only presentation: a hidden Production may still run when its Available permits it.

Removed or changed-definition candidates are skipped. Newly spawned Items are not added midway through an attempt. A later attempt searches again. A retired Self makes **Order → Self** a no-op; it does not substitute a successor.

Recipient Conditions use the attempt's pinned starting facts and captured physical recipient context. Input payment and busy state read the evolving draft, including earlier Outcomes. Invalid definitions and Counter configuration remain errors rather than another candidate's refusal.

## Start and completion

Success means paid work has started, not that its output has been delivered. Timed work earns time from a later simulation step. Zero-duration work attempts its output immediately; nested Orders share the existing bounded Outcome allowance. A blocked output retains the already-paid ready Job for normal retry, with no second payment or refund.

No recipient starting blocks the caller's complete attempt. A later blocking Outcome also rolls back a provisional start, payments and ticket removal; it does not backtrack to another recipient. After a successful outer commit, later independent cancellation does not refund a consumed ticket.

[Understand the caller's retry policy.](outcome-flow.md#what-happens-after-a-block)
