#include "item_move/fn/read_move_path.hpp"
#include "production_input/fn/allocate_materials.hpp"

#include <algorithm>
#include <array>
#include <limits>
#include <memory_resource>
#include <stdexcept>
#include <string>
#include <string_view>

namespace {

using namespace serakki;

void require(bool condition, std::string_view message) {
    if (!condition)
        throw std::runtime_error(std::string{message});
}

class CountedResource final : public std::pmr::memory_resource {
  public:
    std::size_t allocations{};
    std::size_t live_bytes{};

  private:
    void *do_allocate(std::size_t bytes, std::size_t alignment) override {
        auto *result = std::pmr::new_delete_resource()->allocate(bytes, alignment);
        ++allocations;
        live_bytes += bytes;
        return result;
    }

    void do_deallocate(void *pointer, std::size_t bytes, std::size_t alignment) override {
        live_bytes -= bytes;
        std::pmr::new_delete_resource()->deallocate(pointer, bytes, alignment);
    }

    bool do_is_equal(const std::pmr::memory_resource &other) const noexcept override {
        return this == &other;
    }
};

// TS/Rust proofs cannot establish the new C++ BFS or PMR lifetime.
void route_and_reuse_scratch() {
    CountedResource resource;
    {
        MovePathScratch scratch{&resource};
        const std::array mask{Position{1, 3}, Position{2, 3}, Position{3, 3}, Position{1, 4},
                              Position{3, 4}, Position{1, 5}, Position{2, 5}, Position{3, 5}};
        const BoardGeometry board{7, 9, mask};
        const std::array targets{MoveTarget{0, {6, 6}}, MoveTarget{1, {2, 4}},
                                 MoveTarget{2, {6, 2}}};
        const std::array claims{Position{6, 6}, Position{2, 4}, Position{6, 2}};
        auto check = [&](const BoardGeometry &geometry) {
            auto result = read_move_path(geometry, {0, 4}, claims,
                                         {MoveGoal::Kind::nearest, targets}, scratch);
            const auto *target = std::get_if<TargetMove>(&result);
            require(target != nullptr, "maze must reach an endpoint");
            require(target->target_item_ordinal == 2 && target->distance == 8,
                    "sealed nearer target must not hide row-first reachable target");
            require(target->step == MoveStep{{0, 3}, std::nullopt},
                    "equal-length route must keep row-first initial step");
            return target->visited_cells;
        };
        check(board);
        const auto warmed = resource.allocations;
        for (int repetition = 0; repetition < 1000; ++repetition)
            check(board);
        require(resource.allocations == warmed, "warmed dense routing must reuse all PMR storage");
    }
    require(resource.live_bytes == 0, "route scratch destruction must return its resource storage");
}

void route_corner_and_contact() {
    MovePathScratch scratch{std::pmr::new_delete_resource()};
    const std::array mask{Position{0, 1}};
    const BoardGeometry board{2, 2, mask};
    const std::array targets{MoveTarget{4, {1, 1}}};
    const std::array blocked_claims{Position{1, 1}, Position{1, 0}};
    require(std::holds_alternative<BlockedMove>(read_move_path(
                board, {0, 0}, blocked_claims, {MoveGoal::Kind::nearest, targets}, scratch)),
            "occupied orthogonal and disabled side must prohibit corner cutting");
    const std::array claims{Position{1, 1}};
    auto first = read_move_path(board, {0, 0}, claims, {MoveGoal::Kind::nearest, targets}, scratch);
    const auto *route = std::get_if<TargetMove>(&first);
    require(route && route->distance == 2 && route->step == MoveStep{{1, 0}, std::nullopt},
            "open orthogonal must retain non-contact first step");
    auto last = read_move_path(board, {1, 0}, claims, {MoveGoal::Kind::nearest, targets}, scratch);
    route = std::get_if<TargetMove>(&last);
    require(route && route->step == MoveStep{{1, 1}, 4},
            "only the final step may claim target contact");

    const BoardGeometry open{2, 2, {}};
    const std::array aliases{MoveTarget{4, {1, 1}}, MoveTarget{9, {1, 1}}};
    auto wandering =
        read_move_path(open, {0, 0}, claims, {MoveGoal::Kind::wander, aliases}, scratch);
    const auto *choices = std::get_if<WanderMove>(&wandering);
    require(choices && choices->count == 3, "Wander must preserve all three legal neighbors");
    require(choices->steps[0] == MoveStep{{1, 0}, std::nullopt} &&
                choices->steps[1] == MoveStep{{0, 1}, std::nullopt} &&
                choices->steps[2] == MoveStep{{1, 1}, 9},
            "Wander must keep row order and last same-cell endpoint occurrence");
}

// A disjoint allocator error would spend one Item twice or falsely block a paid start.
void allocate_overlap_and_reuse() {
    CountedResource resource;
    {
        MaterialAllocationScratch scratch{&resource};
        const std::array<std::uint32_t, 3> abc{0, 1, 2};
        const std::array<std::uint32_t, 3> ade{0, 3, 4};
        const std::array<std::uint32_t, 3> def{3, 4, 5};
        const std::array slots{MaterialSlot{abc, 2}, MaterialSlot{ade, 2}, MaterialSlot{def, 1},
                               MaterialSlot{def, 1}};
        const std::array<std::uint32_t, 2> expected_first{1, 2};
        const std::array<std::uint32_t, 2> expected_second{0, 4};
        const std::array<std::uint32_t, 1> expected_third{5};
        const std::array<std::uint32_t, 1> expected_fourth{3};
        const std::array<std::span<const std::uint32_t>, 4> expected{
            expected_first, expected_second, expected_third, expected_fourth};
        auto check = [&] {
            const auto result = allocate_materials(slots, scratch);
            require(result.size() == expected.size(), "allocation must retain authored slot count");
            for (std::size_t slot = 0; slot < result.size(); ++slot)
                require(std::ranges::equal(result[slot].item_ordinals, expected[slot]),
                        "alternating path must preserve exact disjoint candidate preference");
        };
        check();
        const auto warmed = resource.allocations;
        for (int repetition = 0; repetition < 1000; ++repetition)
            check();
        require(resource.allocations == warmed, "warmed matching must reuse all PMR storage");

        // Candidate representatives may relabel external identities without changing
        // narrow-first matching, alternating paths or returned occurrence preference.
        const std::array<std::uint32_t, 6> relabel{83, 9, 17, 4, 99, 2};
        const std::array renamed_abc{relabel[0], relabel[1], relabel[2]};
        const std::array renamed_ade{relabel[0], relabel[3], relabel[4]};
        const std::array renamed_def{relabel[3], relabel[4], relabel[5]};
        const std::array renamed{MaterialSlot{renamed_abc, 2}, MaterialSlot{renamed_ade, 2},
                                 MaterialSlot{renamed_def, 1}, MaterialSlot{renamed_def, 1}};
        const auto renamed_result = allocate_materials(renamed, scratch);
        require(renamed_result.size() == expected.size(),
                "Relabeling must retain every authored material slot");
        for (std::size_t slot = 0; slot < renamed_result.size(); ++slot) {
            require(renamed_result[slot].item_ordinals.size() == expected[slot].size(),
                    "Relabeling must preserve each complete material allocation");
            for (std::size_t index = 0; index < expected[slot].size(); ++index)
                require(renamed_result[slot].item_ordinals[index] == relabel[expected[slot][index]],
                        "Numeric identity labels must not choose a different material");
        }

        const std::array<std::uint32_t, 2> broad{7, 9};
        const std::array<std::uint32_t, 1> narrow{7};
        const std::array overlapping{MaterialSlot{broad, 1}, MaterialSlot{narrow, 1}};
        auto result = allocate_materials(overlapping, scratch);
        require(result[0].item_ordinals.size() == 1 && result[0].item_ordinals[0] == 9 &&
                    result[1].item_ordinals.size() == 1 && result[1].item_ordinals[0] == 7,
                "narrow input must keep its only material instead of losing it to broad input");

        const std::array<std::uint32_t, 3> repeated{std::numeric_limits<std::uint32_t>::max(), 7,
                                                    7};
        const std::array extreme{MaterialSlot{repeated, std::numeric_limits<std::uint64_t>::max()}};
        result = allocate_materials(extreme, scratch);
        require(result.size() == 1 && std::ranges::equal(result[0].item_ordinals, repeated),
                "huge demand must be bounded by actual candidates and preserve occurrences");
        result = allocate_materials({}, scratch);
        require(result.empty(), "scratch reuse must retire previous allocation views");
    }
    require(resource.live_bytes == 0,
            "allocation scratch destruction must return resource storage");
}

} // namespace

void run_spatial_tests() {
    route_and_reuse_scratch();
    route_corner_and_contact();
    allocate_overlap_and_reuse();
}
