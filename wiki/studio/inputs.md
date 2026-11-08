# Inputs and crafting

**[Production](../glossary.md#production) [Inputs](../glossary.md#input) describe what a recipe spends when work starts.** Inputs contain only consumable [Board](../glossary.md#board) materials. For energy or wear, use a start-only **[Available](../glossary.md#available)** [Counter](../glossary.md#counter) [Condition](../glossary.md#condition) and a completion **Counter** [Outcome](../glossary.md#outcome). Reusable tools belong in **[Run while](../glossary.md#run-while)** Conditions.

## Choose the requirement

Open **Behavior → [Production](../glossary.md#production)**, select the recipe, then choose **View inputs → Create input**.

For materials, set **Required item** to a specific [Item](../glossary.md#item), [Group](../glossary.md#group) or explicit Any, then choose **Quantity** and **[Search area](../glossary.md#search-area)**. Quantity is the exact positive number of matching Items needed for one run.

Every material input needs its complete quantity. Different material inputs cannot spend the same identity. An incomplete recipe cannot start and retains no pending request; its materials remain available on the [Board](../glossary.md#board).

## Cook fish with a reusable pan

Create **Raw fish**, **Cooked fish**, **Pan**, and **Stove**. On Stove:

1. Open **Behavior → [Production](../glossary.md#production)**, then choose **Enable → View [Production Lines](../glossary.md#production-recipe) → Create Production recipe**. Name it **Cook fish**.
2. Add **[Materials](../glossary.md#input) → Raw fish**, Quantity **1**, [Search area](../glossary.md#search-area) **Close**.
3. Create a **[Run while](../glossary.md#run-while)** [Condition](../glossary.md#condition) with a Pan count [Rule](../glossary.md#rule): minimum **1**, Search area **Close**. Combine it with any other requirements using AND.
4. Add **View outcomes → Create outcome → [Drop - Local](../glossary.md#drop)**. Select **Cooked fish** and set both quantity bounds to **1**.
5. Set Cook fish’s duration and keep it as the [Item](../glossary.md#item)’s only Production recipe. Under **Item**, choose **[Primary activation](../glossary.md#primary-activation) → [Action](../glossary.md#action)**, then save.

Place the Stove, fish and pan beside each other, then click the Stove. At start, the fish is permanently spent and the pan stays on its [Board](../glossary.md#board) cell. On completion, Cooked fish appears. The same pan can serve another Stove simultaneously. If it disappears or leaves reach, live Run while pauses the work; any matching pan brought back into reach resumes it. No particular pan identity is remembered.

## Match the trigger

| Trigger | How materials are used |
| --- | --- |
| **[Production](../glossary.md#production)** | Waits for complete [Board](../glossary.md#board) supply, then consumes all ingredients atomically at start. |
| **[Apply](../glossary.md#apply) / [Receive](../glossary.md#receive)** | Runs direct [Outcomes](../glossary.md#outcome) on its two participants. Express [Counter](../glossary.md#counter) spending with a branch [Available](../glossary.md#available) [Condition](../glossary.md#condition) and Counter change, or use [Order](../glossary.md#order) to request a [Production recipe](../glossary.md#production-recipe). |
| **[Item](../glossary.md#item) [Intervals](../glossary.md#interval)** | Runs direct Outcomes. Available gates a pulse; [Move](../glossary.md#move) and Apply / Receive express physical consumption. |

Intervals run direct Outcomes without [Inputs](../glossary.md#input). Use the Interval’s **Available** Condition for each pulse and a **Counter** Outcome for a value change. Use Order when the work needs ordinary Production payment and a [Job](../glossary.md#job).

**Close** includes diagonals. Material searches include Board Items with running or paused Jobs. Consuming one aborts its work without refund or result.

A [held Item](../glossary.md#held-item) cannot be spent as an ingredient until released. It still satisfies ordinary presence Rules, so dragging a reusable tool does not itself break **Run while**.

Dropping an Item onto the producer does not feed these Inputs. That gesture follows [manual Apply / Receive or Swap rules](interactions.md#what-a-player-drop-chooses); Production selects ingredients from their actual Board cells.

Consumption destroys each selected identity and its [Inventories](../glossary.md#inventory) at successful start. It cannot spoil or count toward later Conditions during work. Before start, every ingredient remains alive on the Board with ordinary timers and query visibility. Tools use ordinary Conditions: busy tools count and separate [Rules](../glossary.md#rule) may share one witness. Material selection separately excludes its exact consumer.

> **Cancellation is not a refund.** Started Production has already spent ingredients. Cancelling does not consume them again or restore them. A blocked output retries the same paid Job without charging again.

[Production is already paid at start.](outcome-flow.md#production-already-paid-at-start)

[Counter changes](counters.md#change-a-value) · [Build with an Apply / Receive](examples/hammer-house.md)
