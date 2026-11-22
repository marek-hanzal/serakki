#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <optional>
#include <variant>
#include <vector>
#include <cstddef>
#include <type_traits>
#include <utility>

namespace neon {

struct RetireReport;

enum class WorkEventKind : std::uint8_t {
    started,
    completed,
    owner_removed,
    cancelled,
};

struct WorkReceipt {
    WorkEventKind kind = WorkEventKind::started;
    serakki::identity::Identity space = 0;
    serakki::identity::Identity job = 0;
    serakki::identity::Identity owner = 0;
    serakki::uid::Uid item_uid = 0;
    serakki::uid::Uid recipe_uid = 0;
};

struct ResetReceipt {
    serakki::identity::Identity space = 0;
    serakki::uid::Uid space_uid = 0;
    bool initialization = false;
};

struct MoveReceipt {
    serakki::identity::Identity item = 0;
    serakki::uid::Uid item_uid = 0;
    serakki::board::location::Location previous{};
    serakki::board::location::Location location{};
};

struct PlaceReceipt {
    serakki::identity::Identity item = 0;
    serakki::uid::Uid item_uid = 0;
    serakki::board::location::Location previous{};
    serakki::board::location::Location location{};
    serakki::identity::Identity origin = 0;
};

struct SwapReceipt {
    serakki::identity::Identity source = 0;
    serakki::uid::Uid source_uid = 0;
    serakki::identity::Identity target = 0;
    serakki::uid::Uid target_uid = 0;
    serakki::board::location::Location source_loc{};
    serakki::board::location::Location target_loc{};
};

struct InteractionReceipt {
    serakki::identity::Identity space = 0;
    serakki::identity::Identity source = 0;
    serakki::uid::Uid source_uid = 0;
    serakki::identity::Identity target = 0;
    serakki::uid::Uid target_uid = 0;
    serakki::uid::Uid rule_uid = 0;
    bool receive = false;
    bool via_move = false;
    serakki::board::location::Location target_loc{};
};

struct DisappearReceipt {
    serakki::identity::Identity item = 0;
    serakki::uid::Uid item_uid = 0;
    serakki::board::location::Location location{};
    serakki::identity::Identity successor = 0;
    bool visible = true;
};

struct CounterReceiptEv {
    serakki::identity::Identity item = 0;
    serakki::uid::Uid item_uid = 0;
    serakki::uid::Uid counter_uid = 0;
    serakki::counter::state::CounterState previous{};
    serakki::counter::state::CounterState state{};
};

struct RemoveReceipt {
    std::uint32_t capture = 0;
};

struct SpawnReceipt {
    serakki::identity::Identity item = 0;
    serakki::uid::Uid item_uid = 0;
    serakki::identity::Identity origin = 0;
    serakki::board::location::Location location{};
};

struct ConsumeReceipt {
    serakki::identity::Identity space = 0;
    serakki::identity::Identity source = 0;
    serakki::identity::Identity consumer = 0;
    serakki::uid::Uid item_uid = 0;
    serakki::board::location::Location location{};
};

struct NavReceipt {
    serakki::identity::Identity previous = 0;
    serakki::identity::Identity current = 0;
    serakki::uid::Uid destroyed_def = 0;
};

using Receipt = std::variant<
    std::monostate,
    WorkReceipt,
    ResetReceipt,
    MoveReceipt,
    PlaceReceipt,
    SwapReceipt,
    InteractionReceipt,
    DisappearReceipt,
    CounterReceiptEv,
    RemoveReceipt,
    SpawnReceipt,
    ConsumeReceipt,
    NavReceipt>;

class ReceiptArena {
  public:
    struct Mark {
        std::size_t receipts = 0;
        std::size_t captures = 0;
        bool has_work_starts = false;
    };

    void clear() noexcept {
        receipts_.clear();
        captures_.clear();
        has_work_starts_ = false;
    }

    [[nodiscard]] Mark mark() const noexcept {
        return {receipts_.size(), captures_.size(), has_work_starts_};
    }

    void truncate(Mark m) noexcept {
        receipts_.resize(m.receipts);
        captures_.resize(m.captures);
        has_work_starts_ = m.has_work_starts;
    }

    [[nodiscard]] std::uint32_t reserve() {
        const auto idx = static_cast<std::uint32_t>(receipts_.size());
        receipts_.emplace_back(std::monostate{});
        return idx;
    }

    template <typename T>
    void fill(std::uint32_t idx, T &&val) {
        if constexpr (std::is_same_v<std::decay_t<T>, WorkReceipt>) {
            if (val.kind == WorkEventKind::started) has_work_starts_ = true;
        }
        receipts_[idx] = std::forward<T>(val);
    }

    template <typename T>
    std::uint32_t append(T &&val) {
        if constexpr (std::is_same_v<std::decay_t<T>, WorkReceipt>) {
            if (val.kind == WorkEventKind::started) has_work_starts_ = true;
        }
        const auto idx = static_cast<std::uint32_t>(receipts_.size());
        receipts_.emplace_back(std::forward<T>(val));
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

    [[nodiscard]] std::size_t size() const noexcept { return receipts_.size(); }
    [[nodiscard]] const Receipt &at(std::size_t i) const noexcept { return receipts_[i]; }
    [[nodiscard]] const serakki::item::state::ItemState &capture(std::uint32_t i) const noexcept {
        return captures_[i];
    }
    [[nodiscard]] bool has_work_starts() const noexcept { return has_work_starts_; }

  private:
    std::vector<Receipt> receipts_;
    std::vector<serakki::item::state::ItemState> captures_;
    bool has_work_starts_ = false;
};

} // namespace neon
