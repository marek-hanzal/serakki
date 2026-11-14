#pragma once

#include "runtime_memory/service/runtime_memory.hpp"

#include <array>
#include <chrono>
#include <cstddef>
#include <cstdint>
#include <memory>
#include <span>
#include <vector>

namespace serakki {

enum class ProfileOperation : std::uint8_t {
    tick,
    runnable_jobs,
    job_credit,
    job_completion,
    item_intervals,
    condition,
    query,
    move,
    material_allocation,
    interaction,
    outcome,
    atmosphere,
    validation,
    event_projection,
    serialization,
    count
};

enum class ProfileLevel : std::uint8_t { off, aggregate, trace };

struct OperationProfile {
    std::uint64_t calls = 0;
    std::uint64_t elapsed_ns = 0;
    std::uint64_t maximum_ns = 0;
    std::uint64_t work_units = 0;
};

struct ProfileRecord {
    std::uint64_t tick = 0;
    std::uint64_t elapsed_ns = 0;
    std::uint64_t work_units = 0;
    std::uint32_t subject = 0;
    ProfileOperation operation = ProfileOperation::tick;
};

struct ProfileRecords {
    std::span<const ProfileRecord> first;
    std::span<const ProfileRecord> second;
};

// A bounded single-writer trace with inclusive domain durations. Overlapping
// parent/child times must not be added. Output encoding belongs outside the core.
class EngineProfile {
  public:
    EngineProfile(std::shared_ptr<RuntimeMemory> memory, ProfileLevel level,
                  std::size_t record_capacity);
    EngineProfile(const EngineProfile &) = delete;
    EngineProfile &operator=(const EngineProfile &) = delete;

    [[nodiscard]] bool enabled() const noexcept;
    void record(ProfileOperation operation, std::uint64_t tick, std::uint32_t subject,
                std::uint64_t elapsed_ns, std::uint64_t work_units = 0) noexcept;
    [[nodiscard]] const OperationProfile &operation(ProfileOperation operation) const;
    // Borrowed spans are valid only until the next record on this profile.
    [[nodiscard]] ProfileRecords records() const noexcept;
    [[nodiscard]] std::uint64_t overwritten_records() const noexcept;

  private:
    std::shared_ptr<RuntimeMemory> memory_;
    ProfileLevel level_;
    std::array<OperationProfile, static_cast<std::size_t>(ProfileOperation::count)> operations_{};
    std::pmr::vector<ProfileRecord> records_;
    std::size_t next_ = 0;
    std::size_t recorded_ = 0;
    std::uint64_t overwritten_ = 0;
};

class ProfileScope {
  public:
    ProfileScope(EngineProfile *profile, ProfileOperation operation, std::uint64_t tick,
                 std::uint32_t subject = 0) noexcept;
    ProfileScope(const ProfileScope &) = delete;
    ProfileScope &operator=(const ProfileScope &) = delete;
    ~ProfileScope();
    void work_units(std::uint64_t count) noexcept;

  private:
    EngineProfile *profile_;
    ProfileOperation operation_;
    std::uint64_t tick_;
    std::uint32_t subject_;
    std::uint64_t work_units_ = 0;
    std::chrono::steady_clock::time_point start_;
};

} // namespace serakki
