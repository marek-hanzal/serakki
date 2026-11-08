# From clicks to production orders

Build a sawmill the player can operate by hand, request through batch tickets, and finally automate.

Create **Log**, **Plank**, **Sawmill**, **Plank order** and **Automation module** [Items](../../glossary.md#item) using [Studio setup](../overview.md). Leave free [Board](../../glossary.md#board) cells beside the sawmill for products.

## Start with one manual job

1. On **Sawmill**, open **Behavior → [Production](../../glossary.md#production) → Enable → View [Production Lines](../../glossary.md#production-recipe) → Create Production recipe**. Name it **Saw plank**.
2. In **View inputs → Create input → [Materials](../../glossary.md#input)**, select **Log**, **Quantity → 1**, **[Search area](../../glossary.md#search-area) → Close**.
3. Choose **View outcomes → Create outcome → [Drop - Local](../../glossary.md#drop)**. Select **Plank** and set both quantity bounds to **1**.
4. Set **Duration (mm:ss) → 2**. In **[Item](../../glossary.md#item)**, set **[Primary activation](../../glossary.md#primary-activation) → [Action](../../glossary.md#action)**, then save.

Place the sawmill beside three Logs. Click once. One Log is spent immediately and a Plank appears after two seconds. Click again after it finishes. A busy sawmill or missing Log refuses the attempt; adding a Log later makes a new click possible.

## Give the player a batch ticket

A **Plank order** holds the number of runs still requested. The ticket spends its own Units; Sawmill keeps its ordinary recipe.

1. On Plank order, choose **[Item](../../glossary.md#item) → View counters → Create counter**. Name it **Units**, set **Initial value → 3**, **Minimum → 0**, and **Maximum → 3**.
2. Create an **[Apply](../../glossary.md#apply)** interaction selecting **Sawmill**. Its [Available](../../glossary.md#available) [Condition](../../glossary.md#condition) requires **[Counter Value — Self](../../glossary.md#counter) → Units → Minimum value 1**.
3. In its **Dragged Item** branch, add **[Direct outcomes](../../glossary.md#direct-outcomes) → Counter**, choose **Units** and set **Change → −1**. [Self](../../glossary.md#self) is this ticket.
4. In its **Target Item** branch, add **Direct outcomes → [Order](../../glossary.md#order) → Target → Self → [Production Line](../../glossary.md#production-recipe) → Saw plank**. Self is the contacted sawmill.
5. Add a separate **[Interval](../../glossary.md#interval)** with **Period (mm:ss) → 1**. Its **Available** Condition checks **Units → Maximum value 0**, with Minimum cleared. Give it **View outcomes → [Remove](../../glossary.md#remove)**, then save.

Drag the ticket onto a ready sawmill. One Unit and one Log are spent in the same atomic interaction, and the paid [Job](../../glossary.md#job) starts. A busy sawmill or missing Log rejects the complete interaction, including the Unit change. After the last Unit is spent, the ticket disappears on its next cleanup pulse. The ticket owns no paid work; the sawmill's final Job can still finish.

## Automate the ticket's requests

Let an **Automation module** enable periodic requests from nearby tickets.

1. On **Plank order**, create an **[Interval](../../glossary.md#interval)** with **Period (mm:ss) → 1**.
2. Its **[Available](../../glossary.md#available)** [Condition](../../glossary.md#condition) combines **Units ≥ 1** and **[Item](../../glossary.md#item) exists → Automation module → [Search area](../../glossary.md#search-area) Any** using **AND**.
3. Add an **[Order](../../glossary.md#order)** [Outcome](../../glossary.md#outcome) targeting **Selected Item → Sawmill**, **Search area → Close**, **[Production Line](../../glossary.md#production-recipe) → Saw plank**.
4. Add a **[Counter](../../glossary.md#counter)** Outcome after it: **Units → Change −1**. Save.

Place the module, one ticket and three Logs beside the sawmill. Each ticket pulse tries to start one ready sawmill. A refused Order leaves its Units unchanged; the next pulse tries again. Each successful start spends that ticket's own Unit. After three starts it disappears.

Try two tickets beside one sawmill. Once one starts work, the busy machine rejects the other ticket without charging it. With multiple sawmills, each ticket orders one ready recipient per successful pulse. The factory never searches for a ticket's Counter or chooses a different payer.

Removing the module stops automatic requests. Manual ticket interactions still work.

For continuous stock production, give **Sawmill** its own Interval gated by the module with **Order → [Self](../../glossary.md#self) → Saw plank**. That factory needs Logs and output space; it spends no ticket Units.

## Build progression around the pieces

Give the player **Sawmill** first, **Plank orders** later, and the **Automation module** after that. Author recipes or rewards that create those [Items](../../glossary.md#item). Players can see remaining Units and move tickets between workshops.

**Units pays for a start.** Cancelling started work keeps the Unit spent. A full output area retains already-paid work until its Plank fits. [Compare start, completion and rollback.](../orders.md#start-and-completion)

Next [Order](../orders.md) · [Counter changes](../counters.md#change-a-value) · [Inputs](../inputs.md)
