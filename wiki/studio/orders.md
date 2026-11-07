# Order

**Order queues one exact Production action on one Item.** Use it for a dispatch ticket, a controller operating a machine, or a Space assigning work automatically.

## Choose the action

In a recipe, add **Outcomes → Direct outcomes → Order**:

| Field | Meaning |
| --- | --- |
| **Target → Self** | Request work on this branch’s actual Item. |
| **Target → Selected Item** | Find a Board instance of the chosen Item in **Search area**. Available on Space Lines too. |
| **Production Line** | Select an exact timed Line independently of Default or its interface. |

Each Production Line has its own recipe and UID, even when two Lines share a title. Groups cannot select a shared Production action, and candidates use ordinary Board admission.

## Dispatch tickets to a machine

Create **Ticket** and **Machine** Items and a **Workshop** Space. Give Machine a Production named **Make plank** with its own inputs and results.

1. In **Workshop → Interval**, enable the timer and set its duration to one second. Choose **View lines → Create Line** and name it **Dispatch ticket**.
2. Add **Materials — Consume → Ticket**, Quantity **1**, Search area **Any**.
3. Add an **Order** Outcome: **Selected Item → Machine**, Search area **Any**, Production **Make plank**.
4. Save Workshop and test with a Ticket and Machine on its Board.

Each successful pulse spends one ticket and queues one request. If every machine refuses, that pulse leaves the ticket intact. If inputs for Make plank are missing, its accepted request can wait for ordinary complete Board supply.

## How a recipient is chosen

Order tries captured candidates nearest first by horizontal plus vertical distance, then in stable Board order. A full queue, failed Production Available Condition, unavailable Counter payment, or unavailable effective duration makes it try another candidate. It stops at the first acceptance.

Busy Items can accept when their **Queue capacity** has room; active work counts toward that capacity. **Visible** is only presentation: an enabled hidden Production can receive an Order. Use the Production’s **Available** to control permission.

Removed, stored, or changed-definition candidates are skipped. Newly spawned Items are not added midway through that attempt; a later attempt searches again.

If an earlier Remove or Replace retired Self, **Order → Self** does nothing. A query still requires one of its captured candidates to accept; it does not switch to the replacement.

Recipient Production Available and duration Influence Conditions read the attempt’s starting facts. Queue capacity and Counter affordability read earlier Outcomes’ changes. Acceptance does not capture a job duration; actual start evaluates it again.

## Acceptance is not completion

Order adds **one queue request**. It does not fill the queue, spend or reserve Counter costs, start a job recursively, or guarantee its eventual output. Actual start rechecks live requirements, pays costs, and captures duration normally. Conditions or funds changing afterward can leave accepted requests waiting.

No recipient accepting blocks the caller’s attempt. A later blocking Outcome also undoes a provisional Order; it does not backtrack and try another machine. Once committed, ordinary later cancellation does not refund a consumed dispatch ticket.

Production processes the request in its normal queue phase. An Order accepted during a Reaction reaches that phase on the next simulation step.

[Understand the caller’s retry policy.](outcome-flow.md#what-happens-after-a-block)
