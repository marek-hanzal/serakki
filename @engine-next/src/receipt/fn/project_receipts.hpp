#pragma once

#include "receipt/service/receipt_log.hpp"
#include "world/service/world_read.hpp"

#include <vector>

namespace serakki::inline next {
    // Publishes the receipts a command's final World still witnesses, in order:
    // Counter changes of Items that existed before or exist after, removals and
    // disappearances of Items that existed before, births and placements whose
    // Item ends where they put it, starts of Jobs that survive or settle in this
    // command, and every other fact. A change of the current Space is reported
    // once, last, naming the destroyed Space it left.
    void project_receipts(const ReceiptLog &log, const WorldRead &final, Identity base_cursor, Identity original_current,
                          std::vector<Event> &events);
} // namespace serakki::inline next
