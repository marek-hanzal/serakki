#pragma once

#include "movement/service/movement.hpp"
#include "production/service/material_allocator.hpp"
#include <nlohmann/json.hpp>
#include <optional>

namespace serakki {
// Numeric UI reads own no World state. Their one caller-owned fence pins every
// Condition, material and ownership observation used by a completed DTO.
class GameView {
  public:
    struct DetailSubject {
        Identity item = 0;
        std::optional<CapturedItem> removed;
        std::uint64_t removed_at = 0;
    };
    struct Target {
        BoardLocation location;
        std::optional<SemanticDropOccupant> occupant;
    };
    enum class Invalidation : std::uint8_t { none, unavailable, moved };
    struct Interaction {
        std::uint64_t id = 0, target_revision = 0;
        SemanticDropSource source;
        Identity hold = 0;
        std::optional<Target> target;
        Invalidation invalidated = Invalidation::none;
    };
    GameView(const Catalog &catalog, Conditions &conditions, Movement &movement)
        : catalog_(catalog), conditions_(conditions), movement_(movement), materials_(catalog) {}
    [[nodiscard]] nlohmann::ordered_json board(const WorldRead &read, Identity space,
                                               std::uint64_t epoch,
                                               const nlohmann::ordered_json &notice);
    [[nodiscard]] nlohmann::ordered_json detail(const WorldRead &read, std::uint64_t watch,
                                                const DetailSubject &subject);
    [[nodiscard]] nlohmann::ordered_json interaction(const WorldRead &read,
                                                     const Interaction &interaction, bool simple);
    [[nodiscard]] nlohmann::ordered_json production_status(const WorldRead &read, Identity owner);
    [[nodiscard]] nlohmann::ordered_json instances(const WorldRead &read,
                                                   const nlohmann::ordered_json &filters) const;
    [[nodiscard]] nlohmann::ordered_json inspect(const WorldRead &read,
                                                 std::optional<Identity> item) const;
    [[nodiscard]] nlohmann::ordered_json board_text(const WorldRead &read, Identity space) const;
    [[nodiscard]] DefinitionId material(const WorldRead &read, ItemHandle item);
    [[nodiscard]] bool shortcut(const WorldRead &read, ItemHandle item);
    [[nodiscard]] bool control_enabled(const WorldRead &read, ItemHandle owner, CatalogSlot recipe,
                                       std::optional<Identity> job);

  private:
    struct LineState {
        nlohmann::ordered_json value;
        bool visible = false, enabled = false, play_ready = false;
    };
    [[nodiscard]] ConditionResult gate(const WorldRead &read, ItemHandle owner,
                                       CatalogReference condition, bool explain);
    [[nodiscard]] LineState detail_line(const WorldRead &read, const CatalogItem &item,
                                        const CatalogRecipe &line, std::optional<ItemHandle> owner,
                                        std::optional<PaidJob> job);
    const Catalog &catalog_;
    Conditions &conditions_;
    Movement &movement_;
    MaterialAllocator materials_;
};
} // namespace serakki
