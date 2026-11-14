#pragma once

#include "runtime_identity/schema/identity_text.hpp"

#include <cstddef>
#include <cstdint>
#include <expected>
#include <memory>
#include <memory_resource>
#include <span>
#include <string_view>
#include <vector>

namespace serakki {

enum class IdentityIssue : std::uint8_t { source_exhausted, replay_exhausted };
enum class IdentityReplayStatus : std::uint8_t { matched, exhausted, unused };

struct IdentityReplayReceipt {
    IdentityReplayStatus status;
    std::size_t consumed{};
    std::size_t provided{};
    friend bool operator==(IdentityReplayReceipt, IdentityReplayReceipt) = default;
};

// One entropy owner stays outside Runtime drafts. Neither rollback nor replay
// rewinds its namespace counter; an active tape replaces only that call's draws.
class RuntimeIdentity {
  public:
    RuntimeIdentity(std::string_view utf8_namespace, std::shared_ptr<RuntimeMemory> memory);
    RuntimeIdentity(const RuntimeIdentity &) = delete;
    RuntimeIdentity &operator=(const RuntimeIdentity &) = delete;

    void begin_replay(std::span<const IdentityText> tokens);
    [[nodiscard]] bool replay_active() const noexcept;
    [[nodiscard]] IdentityReplayReceipt finish_replay();
    [[nodiscard]] std::expected<IdentityText, IdentityIssue> issue();

  private:
    std::shared_ptr<RuntimeMemory> memory_;
    IdentityText prefix_;
    std::pmr::vector<IdentityText> tape_;
    std::uint64_t next_{};
    std::size_t consumed_{};
    bool exhausted_{};
    bool active_{};
};

} // namespace serakki
