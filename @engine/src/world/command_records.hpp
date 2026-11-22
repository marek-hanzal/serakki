#pragma once

/* Complete types of the Record variant's alternatives. */
// IWYU pragma: begin_exports
#include "counter-record/schema/counter_change_record.hpp"
#include "item-record/schema/consume_record.hpp"
#include "item-record/schema/disappear_record.hpp"
#include "item-record/schema/interaction_record.hpp"
#include "item-record/schema/move_record.hpp"
#include "item-record/schema/place_record.hpp"
#include "item-record/schema/remove_record.hpp"
#include "item-record/schema/spawn_record.hpp"
#include "item-record/schema/swap_record.hpp"
#include "job-record/schema/job_record.hpp"
#include "space-record/schema/navigation_record.hpp"
#include "space-record/schema/reset_record.hpp"
// IWYU pragma: end_exports
#include "item-state/schema/item_state.hpp"

#include <cstddef>
#include <cstdint>
#include <optional>
#include <type_traits>
#include <utility>
#include <variant>
#include <vector>

namespace neon {

struct RetireReport;

/*
 * What happened during a command. The empty alternative reserves a position
 * so a record can precede the nested operations it caused.
 */
using Record = std::variant<
    std::monostate,
    serakki::job::record::JobRecord,
    serakki::space::record::ResetRecord,
    serakki::item::record::MoveRecord,
    serakki::item::record::PlaceRecord,
    serakki::item::record::SwapRecord,
    serakki::item::record::InteractionRecord,
    serakki::item::record::DisappearRecord,
    serakki::counter::record::CounterChangeRecord,
    serakki::item::record::RemoveRecord,
    serakki::item::record::SpawnRecord,
    serakki::item::record::ConsumeRecord,
    serakki::space::record::NavigationRecord>;

/*
 * Session owns these ordered records and captured Item states for one
 * command. Rollback trims both to the saved Mark. Session selects records
 * from the accepted command for presentation and published SKB3 events.
 */
class CommandRecords {
  public:
    struct Mark {
        std::size_t records = 0;
        std::size_t captures = 0;
        bool has_job_starts = false;
    };

    void clear() noexcept {
        records_.clear();
        captures_.clear();
        has_job_starts_ = false;
    }

    [[nodiscard]] Mark mark() const noexcept {
        return {records_.size(), captures_.size(), has_job_starts_};
    }

    void truncate(Mark m) noexcept {
        records_.resize(m.records);
        captures_.resize(m.captures);
        has_job_starts_ = m.has_job_starts;
    }

    [[nodiscard]] std::uint32_t reserve() {
        const auto idx = static_cast<std::uint32_t>(records_.size());
        records_.emplace_back(std::monostate{});
        return idx;
    }

    template <typename T>
    void fill(std::uint32_t idx, T &&val) {
        if constexpr (std::is_same_v<std::decay_t<T>, serakki::job::record::JobRecord>) {
            if (val.kind == serakki::job::record::JobRecord::Kind::started) has_job_starts_ = true;
        }
        records_[idx] = std::forward<T>(val);
    }

    template <typename T>
    std::uint32_t append(T &&val) {
        if constexpr (std::is_same_v<std::decay_t<T>, serakki::job::record::JobRecord>) {
            if (val.kind == serakki::job::record::JobRecord::Kind::started) has_job_starts_ = true;
        }
        const auto idx = static_cast<std::uint32_t>(records_.size());
        records_.emplace_back(std::forward<T>(val));
        return idx;
    }

    [[nodiscard]] std::uint32_t store_capture(serakki::item::state::ItemState item) {
        const auto idx = static_cast<std::uint32_t>(captures_.size());
        captures_.push_back(std::move(item));
        return idx;
    }

    /*
     * Records retirement of one Item tree. World supplies the root first
     * so the returned capture can serve as the command's terminal state.
     */
    std::optional<std::uint32_t> append_item_retirement(RetireReport &&report);

    [[nodiscard]] std::size_t size() const noexcept { return records_.size(); }
    [[nodiscard]] const Record &at(std::size_t i) const noexcept { return records_[i]; }
    [[nodiscard]] const serakki::item::state::ItemState &capture(std::uint32_t i) const noexcept {
        return captures_[i];
    }
    [[nodiscard]] bool has_job_starts() const noexcept { return has_job_starts_; }

  private:
    std::vector<Record> records_;
    std::vector<serakki::item::state::ItemState> captures_;
    bool has_job_starts_ = false;
};

} // namespace neon
