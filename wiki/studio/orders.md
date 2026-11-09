# Order

**[Order](../glossary.md#order) immediately starts one exact [Production recipe](../glossary.md#production-recipe) on one ready [Item](../glossary.md#item).** It uses the same atomic start as a manual click. A refused attempt leaves no pending request.

## Choose the action

In a recipe's **View outcomes**, choose **Create outcome → [Order](../glossary.md#order)**:

| Field | Meaning |
| --- | --- |
| **Target → [Self](../glossary.md#self)** | Start work on this branch's actual [Item](../glossary.md#item). |
| **Target → Selected Item** | Find a [Board](../glossary.md#board) instance of the chosen Item in **[Search area](../glossary.md#search-area)**. |
| **[Production Line](../glossary.md#production-recipe)** | Select an exact recipe by its [UID](../glossary.md#uid), independently of its interface or duration. |

The recipient must be idle and unheld, satisfy its recipe's [Available](../glossary.md#available) and [Run while](../glossary.md#run-while), and have every material input ready. Success pays the complete recipe atomically and captures its fixed duration. [Groups](../glossary.md#group) cannot select a shared Production action.

## Grow from manual work to automation

Start with one manual [Production](../glossary.md#production) click per run. Later, let a physical ticket request work through an [Interval](../glossary.md#interval) and [Order](../glossary.md#order). A ticket's **Units** [Counter](../glossary.md#counter) can pay for several starts, with its own conditional Interval removing it at zero. Finally, give the factory an Interval with **Order → [Self](../glossary.md#self)**, enabled by an automation module.

[Build all three stages with a sawmill and Plank orders.](examples/production-orders.md)

## Dispatch tickets to a machine

Create **Ticket** and **Machine** [Items](../glossary.md#item) and a **Workshop** [Space](../glossary.md#space). Give Machine a [Production](../glossary.md#production) named **Make plank** with its own inputs and results.

1. On **Ticket**, choose **Behavior → [Interval](../glossary.md#interval) → Create interval** and set **Period (mm:ss) → 1**.
2. Open **View outcomes → Create outcome → [Order](../glossary.md#order)**. Set **Target → Selected Item → Machine**, **[Search area](../glossary.md#search-area) → Any**, and **[Production Line](../glossary.md#production-recipe) → Make plank**.
3. Use **Create outcome → [Remove](../glossary.md#remove)** after Order, so a successful start consumes this exact Ticket.
4. Save Ticket and place a Ticket and Machine on Workshop's [Board](../glossary.md#board).

Each successful pulse starts one [Job](../glossary.md#job) and removes its ticket in the same atomic attempt. A busy machine or missing inputs leaves the ticket intact; a later pulse searches again. Multiple tickets compete through ordinary complete input payment.

A ticket carrying Units can own the Interval instead: require Units ≥ 1, Order a ready factory, then decrement its own Units in the same direct plan. A refused Order rolls back the complete attempt; the ticket’s zero-Units Interval removes it at its next pulse after its final successful start. A factory-owned Interval with Order [Self](../glossary.md#self) can perform continuous production or consume physical tickets as material inputs. It cannot charge another Item’s [Counter](../glossary.md#counter).

A persistent automation marker may gate the factory Interval without being consumed. Each eligible pulse is a new attempt; a continuously present marker permits repeated starts. A single-use ticket may instead Order and Remove itself in the same plan, so refusal preserves it and success consumes it.

## See it in Mini

In Mini's **The Order Workshop**, **Order Desk** creates a **Workshop Order Ticket**. The ticket's one-second [Interval](../glossary.md#interval) requires the desk nearby. It Orders **Workshop Oven**'s eight-second **Roast a Skewer** recipe, then Removes itself. The other recipe has the same title and takes two seconds. Each has its own recipe identity.

Try one oven without a **Workshop Ready Sign** and another with a sign next to it. The ticket waits if no oven can start. Give the marked oven an **Workshop Apple Skewer** and it can accept the next attempt, even if the unmarked oven is closer. The successful start spends the ingredient and ticket. Remove the sign during work to pause the oven through [Run while](../glossary.md#run-while), then restore it to finish.

## How a recipient is chosen

[Order](../glossary.md#order) tries captured candidates nearest first, counting a diagonal as one step, just like [Search area](../glossary.md#search-area). Equal distances use [Board](../glossary.md#board) row, column and stable Item identity. Busy or [held Items](../glossary.md#held-item), failed [Available](../glossary.md#available) or [Run while](../glossary.md#run-while), or incomplete inputs make it try another candidate. It stops at the first successful start. **[Visible](../glossary.md#visible)** controls presentation; hidden recipes can still run when their start requirements pass.

Removed or changed-definition candidates are skipped. Newly spawned [Items](../glossary.md#item) are not added midway through an attempt. A later attempt searches again. A retired [Self](../glossary.md#self) makes **Order → Self** a no-op; it does not substitute a successor.

Recipient [Conditions](../glossary.md#condition) use the attempt's pinned starting facts and captured physical recipient context. [Input](../glossary.md#input) payment and busy state read the evolving draft, including earlier [Outcomes](../glossary.md#outcome). Invalid definitions and [Counter](../glossary.md#counter) configuration remain errors rather than another candidate's refusal.

## Start and completion

Success means paid work has started, not that its output has been delivered. All work completes in a later eligible simulation step, including zero-duration recipes. An [Order](../glossary.md#order) never completes its recipe inline, so its output cannot supply a later sibling in the same attempt. A blocked output retains the already-paid ready [Job](../glossary.md#job) for normal retry, with no second payment or refund.

No recipient starting blocks the caller's complete attempt. A later blocking [Outcome](../glossary.md#outcome) also rolls back a provisional start, payments and ticket removal; it does not backtrack to another recipient. After a successful outer commit, later independent cancellation does not refund a consumed ticket.

[Understand the caller's retry policy.](outcome-flow.md#what-happens-after-a-block)
