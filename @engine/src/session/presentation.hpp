#pragma once

#include "board-view/schema/notice.hpp"
#include "detail-subject/schema/subject.hpp"
#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "item-state/schema/item_state.hpp"
#include "kernel/flat_map.hpp"
#include "presentation-fact/schema/fact.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <optional>
#include <span>
#include <vector>

namespace serakki::runtime {
class Runtime;
}

namespace serakki::record {
class Records;
}

namespace neon {

class Presentation {
  public:
    struct LiveNavigation {
        std::uint64_t sequence;
        bool initialized;
    };

    struct Delta {
        std::uint64_t steps = 0;
        std::optional<serakki::detail::subject::Subject> subject;
        std::optional<LiveNavigation> navigation;
        std::optional<serakki::board::view::Notice> notice;
        bool board_retired = false;
        bool reset = false;
        std::vector<serakki::presentation::fact::Fact> facts;
    };

    Presentation() { facts_.reserve(128); }

    [[nodiscard]] std::uint64_t revision() const noexcept { return revision_; }
    [[nodiscard]] std::uint64_t epoch() const noexcept { return epoch_; }
    [[nodiscard]] std::uint64_t steps() const noexcept { return steps_; }
    [[nodiscard]] std::uint64_t reset_revision() const noexcept { return reset_revision_; }
    [[nodiscard]] bool reset_pending() const noexcept { return reset_; }
    [[nodiscard]] std::optional<LiveNavigation> navigation() const noexcept {
        return navigation_baseline_ ? std::nullopt : navigation_;
    }
    [[nodiscard]] bool has_board_facts() const noexcept { return observation_.has_value() && !facts_.empty(); }
    [[nodiscard]] bool pending() const noexcept {
        return reset_ || navigation_.has_value() || !facts_.empty();
    }
    [[nodiscard]] Delta prepare_delta(
        const serakki::runtime::Runtime &world,
        serakki::identity::Identity before_cur,
        serakki::uid::Uid before_def,
        serakki::identity::Identity base_cursor,
        const serakki::record::Records &records,
        std::span<const std::uint32_t> published,
        std::uint64_t next_seq,
        std::uint64_t steps,
        serakki::uid::Uid home_uid
    ) const;

    void apply_delta(Delta delta) noexcept;

    void set_selection(
        std::uint64_t rev,
        std::optional<std::uint64_t> obs,
        std::optional<std::uint64_t> watch,
        serakki::identity::Identity target,
        std::uint64_t cur_seq
    );
    void consume(
        std::uint64_t through_seq,
        std::uint64_t rev,
        std::uint64_t reset_rev,
        std::optional<std::uint64_t> nav_seq
    );
    void reset();

    [[nodiscard]] bool observes_board() const noexcept { return observation_.has_value(); }
    [[nodiscard]] std::optional<std::uint64_t> watch_id() const noexcept { return watch_; }
    [[nodiscard]] const serakki::detail::subject::Subject &watched_subject() const noexcept { return subject_; }
    [[nodiscard]] const std::optional<serakki::board::view::Notice> &board_notice() const noexcept { return notice_; }

    /* Pending facts in command order, borrowed for one synchronous publication read. */
    [[nodiscard]] std::span<const serakki::presentation::fact::Fact> facts() const noexcept { return facts_; }

  private:
    std::uint64_t revision_ = 0;
    std::optional<std::uint64_t> observation_;
    std::uint64_t observed_after_ = 0;
    std::optional<std::uint64_t> watch_;
    serakki::detail::subject::Subject subject_{};
    std::uint64_t epoch_ = 0;
    std::uint64_t steps_ = 0;
    std::uint64_t reset_revision_ = 0;
    bool reset_ = false;
    bool navigation_baseline_ = false;
    std::optional<LiveNavigation> navigation_;
    std::optional<serakki::board::view::Notice> notice_;
    std::vector<serakki::presentation::fact::Fact> facts_;
    mutable std::vector<serakki::identity::Identity> scratch_old_ids_;
    mutable std::vector<serakki::identity::Identity> scratch_moved_items_;
    mutable FlatMap<serakki::identity::Identity, serakki::board::location::Location> scratch_old_locs_;
};

} // namespace neon
