#pragma once

#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "slot/schema/slot.hpp"

#include <cstdint>
#include <optional>
#include <span>
#include <vector>
#include <cstddef>

namespace serakki::runtime {
class Runtime;
}

namespace neon {
class Config;
struct MaterialReq;
struct RecipeDef;

class MaterialAllocator {
  public:
    struct Claim {
        std::size_t input_index = 0;
        serakki::slot::Slot item_slot = kNoSlot;
        serakki::identity::Identity item_id = 0;
    };

    struct Availability {
        std::uint64_t available = 0;
        std::uint64_t missing = 0;
        bool ready = false;
    };

    explicit MaterialAllocator(const Config &cfg) : cfg_(cfg) {}

    [[nodiscard]] std::optional<std::size_t>
    resolve_admitted(const serakki::runtime::Runtime &world, serakki::slot::Slot owner_slot, const RecipeDef &recipe);
    [[nodiscard]] bool ready(const serakki::runtime::Runtime &world, serakki::slot::Slot owner_slot, const RecipeDef &recipe);
    [[nodiscard]] std::vector<Availability>
    inspect(const serakki::runtime::Runtime &world, serakki::slot::Slot owner_slot, const RecipeDef &recipe);
    [[nodiscard]] std::span<const Claim> claims() const noexcept { return claims_; }

  private:
    struct Source {
        serakki::slot::Slot slot = kNoSlot;
        serakki::identity::Identity id = 0;
        DefIdx def_idx = kNoDef;
        std::uint8_t x = 0;
        std::uint8_t y = 0;
        std::uint8_t dist = 0;
    };

    struct Request {
        std::size_t begin = 0;
        std::size_t count = 0;
        std::uint64_t quantity = 0;
        std::uint64_t assigned = 0;
        std::uint32_t visited = 0;
        std::size_t prev = kAbsent;
        std::uint32_t through = 0;
    };

    static constexpr std::size_t kAbsent = static_cast<std::size_t>(-1);

    [[nodiscard]] std::uint64_t
    count_single(const serakki::runtime::Runtime &world, serakki::slot::Slot owner_slot, const MaterialReq &req) const;
    [[nodiscard]] std::optional<std::size_t>
    match(const serakki::runtime::Runtime &world, serakki::slot::Slot owner_slot, const RecipeDef &recipe);
    bool augment(std::size_t input);

    const Config &cfg_;
    std::vector<Source> stock_;
    std::vector<std::uint32_t> candidates_;
    std::vector<Request> requests_;
    std::vector<std::size_t> owners_;
    std::vector<std::size_t> order_;
    std::vector<std::size_t> pending_;
    std::vector<Claim> claims_;
    std::uint32_t stamp_ = 0;
};

} // namespace neon
