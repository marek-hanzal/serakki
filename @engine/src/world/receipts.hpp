#pragma once

#include "kernel/counter.hpp"
#include "kernel/types.hpp"

#include <cstdint>
#include <optional>
#include <variant>
#include <vector>
#include <cstddef>
#include <type_traits>
#include <utility>

namespace neon {

struct NamedCounter {
    DefUid uid = 0;
    CounterState state{};
};

struct NamedSchedule {
    DefUid uid = 0;
    std::uint64_t remaining_ms = 0;
};

struct CapturedItem {
    Identity id = 0;
    Identity revision = 0;
    Identity hold = 0;
    DefUid def_uid = 0;
    BoardLoc location{};
    std::optional<std::vector<NamedCounter>> counters;
    std::optional<std::vector<NamedSchedule>> schedule;
};

enum class WorkEventKind : std::uint8_t {
    started,
    completed,
    owner_removed,
    cancelled,
};

struct WorkReceipt {
    WorkEventKind kind = WorkEventKind::started;
    Identity space = 0;
    Identity job = 0;
    Identity owner = 0;
    DefUid item_uid = 0;
    DefUid recipe_uid = 0;
};

struct ResetReceipt {
    Identity space = 0;
    DefUid space_uid = 0;
    bool initialization = false;
};

struct MoveReceipt {
    Identity item = 0;
    DefUid item_uid = 0;
    BoardLoc previous{};
    BoardLoc location{};
};

struct PlaceReceipt {
    Identity item = 0;
    DefUid item_uid = 0;
    BoardLoc previous{};
    BoardLoc location{};
    Identity origin = 0;
};

struct SwapReceipt {
    Identity source = 0;
    DefUid source_uid = 0;
    Identity target = 0;
    DefUid target_uid = 0;
    BoardLoc source_loc{};
    BoardLoc target_loc{};
};

struct InteractionReceipt {
    Identity space = 0;
    Identity source = 0;
    DefUid source_uid = 0;
    Identity target = 0;
    DefUid target_uid = 0;
    DefUid rule_uid = 0;
    bool receive = false;
    bool via_move = false;
    BoardLoc target_loc{};
};

struct DisappearReceipt {
    Identity item = 0;
    DefUid item_uid = 0;
    BoardLoc location{};
    Identity successor = 0;
    bool visible = true;
};

struct CounterReceiptEv {
    Identity item = 0;
    DefUid item_uid = 0;
    DefUid counter_uid = 0;
    CounterState previous{};
    CounterState state{};
};

struct RemoveReceipt {
    std::uint32_t capture = 0;
};

struct SpawnReceipt {
    Identity item = 0;
    DefUid item_uid = 0;
    Identity origin = 0;
    BoardLoc location{};
};

struct ConsumeReceipt {
    Identity space = 0;
    Identity source = 0;
    Identity consumer = 0;
    DefUid item_uid = 0;
    BoardLoc location{};
};

struct NavReceipt {
    Identity previous = 0;
    Identity current = 0;
    DefUid destroyed_def = 0;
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

    [[nodiscard]] std::uint32_t store_capture(CapturedItem item) {
        const auto idx = static_cast<std::uint32_t>(captures_.size());
        captures_.push_back(std::move(item));
        return idx;
    }

    [[nodiscard]] std::size_t size() const noexcept { return receipts_.size(); }
    [[nodiscard]] const Receipt &at(std::size_t i) const noexcept { return receipts_[i]; }
    [[nodiscard]] const CapturedItem &capture(std::uint32_t i) const noexcept { return captures_[i]; }
    [[nodiscard]] bool has_work_starts() const noexcept { return has_work_starts_; }

  private:
    std::vector<Receipt> receipts_;
    std::vector<CapturedItem> captures_;
    bool has_work_starts_ = false;
};

} // namespace neon
