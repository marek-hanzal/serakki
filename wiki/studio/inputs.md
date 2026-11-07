# Inputs and crafting

**Production Inputs describe what a recipe spends when work starts.** Use materials for ingredients and Counter costs for energy or wear. Reusable tools belong in **Available** Conditions.

## Choose the requirement

Open **Behavior → Production**, select the recipe, then choose **View inputs → Create input**.

| Input | What happens | Example |
| --- | --- | --- |
| **Materials** | Permanently spend matching Board Item copies when Production starts. | Two Wood and one Stone become a house. |
| **Counter cost** | One Item pays a fixed amount from its Counter. | Spend energy or one durability point. |

For materials, set **Required item** to a specific Item, Group or explicit Any, then choose **Quantity** and **Search area**. Quantity is the exact positive number of matching Items needed for one run.

Every material input needs its complete quantity. Different material inputs cannot spend the same identity. An incomplete recipe cannot start and retains no pending request; its materials remain available on the Board.

## Cook fish with a reusable pan

Create **Raw fish**, **Cooked fish**, **Pan**, and **Stove**. On Stove:

1. Open **Behavior → Production**, then choose **Enable → View Production Lines → Create Production action → Line**. Name it **Cook fish**.
2. Add **Materials → Raw fish**, Quantity **1**, Search area **Close**.
3. Create an **Available** Condition with a Pan count Rule: minimum **1**, Search area **Close**. Combine it with any other requirements using AND.
4. Add **Set up outcomes → Direct outcomes → Create outcome → Drop - Local**. Select **Cooked fish** and set both quantity bounds to **1**.
5. Set **Default → Yes** on Cook fish, and set its duration. Under **Item**, choose **Primary activation → Default Production**, then save.

Place the Stove, fish and pan beside each other, then click the Stove. At start, the fish is permanently spent and the pan stays on its Board cell. On completion, Cooked fish appears. The same pan can serve another Stove simultaneously. If it disappears or leaves reach, live Available pauses the work; any matching pan brought back into reach resumes it. No particular pan identity is remembered.

## Match the trigger

| Trigger | How materials are used |
| --- | --- |
| **Production** | Waits for complete Board supply, then pays Counter costs and consumes all ingredients atomically at start. |
| **Apply / Receive** | Runs direct Outcomes on its two participants. Express Counter spending with a branch Available Condition and Counter change, or use Order to request a Production recipe. |
| **Item Intervals** | Runs direct Outcomes. Available gates a pulse; Move and Apply / Receive express physical consumption. |

Reactions run direct Outcomes without Inputs. Use the Reaction’s **Available** Condition for a requirement and a **Counter** Outcome for a value change.

**Close** includes diagonals. Material searches use available Board Items; a busy producer is not an ordinary spare ingredient. A Rule finding an Item is not proof that the same Item can be consumed now.

Dropping an Item onto the producer does not feed these Inputs. That gesture follows [manual Apply / Receive or Swap rules](interactions.md#what-a-player-drop-chooses); Production selects ingredients from their actual Board cells.

Consumption destroys each selected identity and its Inventories at successful start. It cannot spoil or count toward later Conditions during work. Before start, every ingredient remains alive on the Board with ordinary timers and query visibility. Tools use ordinary Conditions: busy tools count and separate Rules may share one witness. Material selection separately excludes its exact consumer and busy producers.

> **Cancellation is not a refund.** Started Production has already spent ingredients and Counter costs. Cancelling does not consume them again or restore them. A blocked output retries the same paid Job without charging again.

[Production is already paid at start.](outcome-flow.md#production-already-paid-at-start)

[Counter costs](counters.md#change-a-value-or-charge-for-an-action) · [Build with an Apply / Receive](examples/hammer-house.md)
