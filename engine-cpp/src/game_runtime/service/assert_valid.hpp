#pragma once

#include <cstddef>
#include <cstdint>
#include <limits>
#include <memory>
#include <memory_resource>
#include <optional>
#include <vector>

namespace serakki {

class GameConfig;
class RuntimeMemory;
struct RuntimeState;
struct DecodedState;

// Execution scratch retains only scalar keys/ordinals, never State payload or
// admission proofs. A failed check leaves disposable contents; reset precedes
// every complete check. One Runtime owns it, outside snapshots and rollback.
class RuntimeValidationScratch {
  public:
    enum class Role : std::uint8_t { item, revision, hold, space, job };
    explicit RuntimeValidationScratch(std::shared_ptr<RuntimeMemory> memory);
    RuntimeValidationScratch(const RuntimeValidationScratch &) = delete;
    RuntimeValidationScratch &operator=(const RuntimeValidationScratch &) = delete;
    RuntimeValidationScratch(RuntimeValidationScratch &&) = delete;
    RuntimeValidationScratch &operator=(RuntimeValidationScratch &&) = delete;

    void reset() noexcept;
    [[nodiscard]] bool insert_role(std::uint64_t id, std::size_t ordinal, Role role);
    [[nodiscard]] std::optional<std::size_t> find_role(std::uint64_t id, Role role) const noexcept;
    [[nodiscard]] bool insert_job_owner(std::uint64_t owner, std::size_t ordinal);
    [[nodiscard]] std::size_t insert_cell(std::uint64_t space, std::uint64_t x, std::uint64_t y,
                                          std::size_t ordinal);
    [[nodiscard]] std::size_t capacity_bytes() const noexcept;

  private:
    static constexpr auto empty = std::numeric_limits<std::size_t>::max();
    struct RoleBucket {
        std::uint64_t id = 0;
        std::size_t ordinal = empty;
        Role role = Role::item;
    };
    struct OwnerBucket {
        std::uint64_t owner = 0;
        std::size_t ordinal = empty;
    };
    struct CellBucket {
        std::uint64_t space = 0, x = 0, y = 0;
        std::size_t ordinal = empty;
    };
    void grow_roles();
    void grow_job_owners();
    void grow_cells();
    // This lease must outlive every PMR vector, including constructor unwinding.
    std::shared_ptr<RuntimeMemory> memory_;
    std::pmr::vector<RoleBucket> roles_;
    std::pmr::vector<OwnerBucket> job_owners_;
    std::pmr::vector<CellBucket> cells_;
    std::size_t role_count_ = 0, owner_count_ = 0, cell_count_ = 0;
};

// Direct callers always admit every invariant with cold execution scratch.
void assert_valid(const RuntimeState &state, const GameConfig &config);
void assert_valid(const DecodedState &state, const GameConfig &config);
// Runtime reuses storage, never an earlier validation result. Both overloads run
// the same complete policy and preserve original wide ingress coordinates.
void assert_valid(const RuntimeState &state, const GameConfig &config,
                  RuntimeValidationScratch &scratch);
void assert_valid(const DecodedState &state, const GameConfig &config,
                  RuntimeValidationScratch &scratch);

} // namespace serakki
