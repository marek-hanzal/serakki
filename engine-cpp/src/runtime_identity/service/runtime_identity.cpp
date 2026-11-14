#include "runtime_identity/service/runtime_identity.hpp"
#include "runtime_memory/service/runtime_memory.hpp"

#include <array>
#include <charconv>
#include <limits>
#include <stdexcept>
#include <utility>

namespace serakki {
namespace {

std::shared_ptr<RuntimeMemory> checked_memory(std::shared_ptr<RuntimeMemory> memory) {
    if (!memory)
        throw std::invalid_argument("RuntimeIdentity requires a memory owner");
    return memory;
}

} // namespace

RuntimeIdentity::RuntimeIdentity(std::string_view utf8_namespace,
                                 std::shared_ptr<RuntimeMemory> memory)
    : memory_(checked_memory(std::move(memory))),
      prefix_(IdentityText::from_parts(utf8_namespace, ":", memory_)), tape_(memory_.get()) {}

void RuntimeIdentity::begin_replay(std::span<const IdentityText> tokens) {
    if (active_)
        throw std::logic_error("Identity replay calls cannot overlap");
    for (const auto &token : tokens)
        if (!token.present())
            throw std::invalid_argument("Recorded identity must be present text");
    tape_.assign(tokens.begin(), tokens.end());
    consumed_ = 0;
    exhausted_ = false;
    active_ = true;
}

bool RuntimeIdentity::replay_active() const noexcept { return active_; }

IdentityReplayReceipt RuntimeIdentity::finish_replay() {
    if (!active_)
        throw std::logic_error("Only an active identity replay can finish");
    const auto status = exhausted_                 ? IdentityReplayStatus::exhausted
                        : consumed_ < tape_.size() ? IdentityReplayStatus::unused
                                                   : IdentityReplayStatus::matched;
    const IdentityReplayReceipt receipt{status, consumed_, tape_.size()};
    active_ = false;
    tape_.clear();
    consumed_ = 0;
    exhausted_ = false;
    return receipt;
}

std::expected<IdentityText, IdentityIssue> RuntimeIdentity::issue() {
    if (active_) {
        if (consumed_ == tape_.size()) {
            exhausted_ = true;
            return std::unexpected(IdentityIssue::replay_exhausted);
        }
        return tape_[consumed_++];
    }
    if (next_ == std::numeric_limits<std::uint64_t>::max())
        return std::unexpected(IdentityIssue::source_exhausted);
    ++next_;
    std::array<char, 20> digits;
    const auto written = std::to_chars(digits.data(), digits.data() + digits.size(), next_);
    if (written.ec != std::errc{})
        throw std::logic_error("Identity counter formatting failed");
    return IdentityText::from_parts(
        prefix_.text(), {digits.data(), static_cast<std::size_t>(written.ptr - digits.data())},
        memory_);
}

} // namespace serakki
