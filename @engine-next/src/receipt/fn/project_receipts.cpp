#include "receipt/fn/project_receipts.hpp"

#include <boost/unordered/unordered_flat_set.hpp>

namespace serakki::inline next {
    void project_receipts(const ReceiptLog &log, const WorldRead &final, Identity base_cursor, Identity original_current,
                          std::vector<Event> &events) {
        const auto before = [&](Identity id) { return id != 0 && id <= base_cursor; };
        const auto alive = [&](Identity id) { return final.item_row(id) != no_row; };
        const auto placed = [&](Identity id, Uid definition, const Location &location) {
            const auto row = final.item_row(id);
            if (row == no_row)
                return false;
            const auto core = final.item_core(row);
            const auto cell = final.item_cell(row);
            return final.config().items()[core.definition].uid == definition &&
                   final.space(core.space).id == location.space && cell.x == location.position.x &&
                   cell.y == location.position.y;
        };
        // Jobs issued in this command that completed or aborted before it ended.
        boost::unordered_flat_set<Identity> settled;
        for (const auto &receipt : log.receipts())
            if (const auto *completed = std::get_if<JobCompleted>(&receipt.event); completed && !before(completed->job_id))
                settled.insert(completed->job_id);
            else if (const auto *aborted = std::get_if<JobAborted>(&receipt.event); aborted && !before(aborted->job_id))
                settled.insert(aborted->job_id);
        Uid destroyed = 0;
        for (const auto &receipt : log.receipts()) {
            if (receipt.navigation) {
                const auto &navigation = std::get<CurrentSpaceChanged>(receipt.event);
                if (destroyed == 0 && navigation.previous_space == original_current)
                    destroyed = navigation.destroyed_space_uid.value_or(0);
                continue;
            }
            const bool keep = std::visit(
                [&]<class Fact>(const Fact &fact) {
                    if constexpr (std::is_same_v<Fact, CounterChanged>)
                        return before(fact.item_id) || alive(fact.item_id);
                    else if constexpr (std::is_same_v<Fact, ItemRemoved>)
                        return before(fact.snapshot.id);
                    else if constexpr (std::is_same_v<Fact, ItemDisappeared>)
                        return before(fact.item_id) && receipt.visible && !alive(fact.item_id) &&
                               (receipt.successor == 0 || !alive(receipt.successor));
                    else if constexpr (std::is_same_v<Fact, ItemSpawned> || std::is_same_v<Fact, ItemPlaced>)
                        return placed(fact.item_id, fact.item_uid, fact.location);
                    else if constexpr (std::is_same_v<Fact, JobStarted>)
                        return final.job_row(fact.job_id) != no_row || settled.contains(fact.job_id);
                    else
                        return true;
                },
                receipt.event
            );
            if (keep)
                events.push_back(receipt.event);
        }
        if (const auto current = final.places().current; current != original_current) {
            if (final.space_row(original_current) != no_row)
                destroyed = 0;
            events.emplace_back(CurrentSpaceChanged{
                original_current, current, destroyed == 0 ? std::nullopt : std::optional{destroyed}
            });
        }
    }
} // namespace serakki::inline next
