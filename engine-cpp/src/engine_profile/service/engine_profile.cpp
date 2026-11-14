#include "engine_profile/service/engine_profile.hpp"

#include <algorithm>
#include <stdexcept>
#include <utility>

namespace serakki {
namespace {
std::shared_ptr<RuntimeMemory> checked_memory(std::shared_ptr<RuntimeMemory> memory) {
    if (!memory) {
        throw std::invalid_argument("EngineProfile requires a memory owner");
    }
    return memory;
}
} // namespace

EngineProfile::EngineProfile(std::shared_ptr<RuntimeMemory> memory, ProfileLevel level,
                             std::size_t record_capacity)
    : memory_(checked_memory(std::move(memory))), level_(level), records_(memory_.get()) {
    if (level_ == ProfileLevel::trace) {
        records_.resize(record_capacity);
    }
}

bool EngineProfile::enabled() const noexcept { return level_ != ProfileLevel::off; }

void EngineProfile::record(ProfileOperation operation, std::uint64_t tick, std::uint32_t subject,
                           std::uint64_t elapsed_ns, std::uint64_t work_units) noexcept {
    if (!enabled() || static_cast<std::size_t>(operation) >= operations_.size()) {
        return;
    }
    auto &aggregate = operations_[static_cast<std::size_t>(operation)];
    ++aggregate.calls;
    aggregate.elapsed_ns += elapsed_ns;
    aggregate.maximum_ns = std::max(aggregate.maximum_ns, elapsed_ns);
    aggregate.work_units += work_units;
    if (level_ != ProfileLevel::trace) {
        return;
    }
    if (records_.empty()) {
        ++overwritten_;
        return;
    }
    records_[next_] = {tick, elapsed_ns, work_units, subject, operation};
    next_ = (next_ + 1) % records_.size();
    if (recorded_ < records_.size()) {
        ++recorded_;
    } else {
        ++overwritten_;
    }
}

const OperationProfile &EngineProfile::operation(ProfileOperation operation) const {
    return operations_.at(static_cast<std::size_t>(operation));
}

ProfileRecords EngineProfile::records() const noexcept {
    const std::span<const ProfileRecord> records(records_);
    if (recorded_ < records.size()) {
        return {records.first(recorded_), {}};
    }
    return {records.subspan(next_), records.first(next_)};
}

std::uint64_t EngineProfile::overwritten_records() const noexcept { return overwritten_; }

ProfileScope::ProfileScope(EngineProfile *profile, ProfileOperation operation, std::uint64_t tick,
                           std::uint32_t subject) noexcept
    : profile_(profile != nullptr && profile->enabled() ? profile : nullptr), operation_(operation),
      tick_(tick), subject_(subject),
      start_(profile_ == nullptr ? std::chrono::steady_clock::time_point{}
                                 : std::chrono::steady_clock::now()) {}

ProfileScope::~ProfileScope() {
    if (profile_ != nullptr) {
        const auto elapsed = std::chrono::duration_cast<std::chrono::nanoseconds>(
                                 std::chrono::steady_clock::now() - start_)
                                 .count();
        profile_->record(operation_, tick_, subject_,
                         elapsed < 0 ? 0 : static_cast<std::uint64_t>(elapsed), work_units_);
    }
}

void ProfileScope::work_units(std::uint64_t count) noexcept { work_units_ = count; }

} // namespace serakki
