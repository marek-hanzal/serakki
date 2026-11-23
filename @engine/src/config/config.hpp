#pragma once

#include "atmosphere/schema/definition.hpp"
#include "config/config_types.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "recipe/schema/recipe.hpp"
#include "selector/schema/kind.hpp"
#include "selector/schema/selector.hpp"
#include "space/schema/definition.hpp"
#include "uid/schema/uid.hpp"
#include "definition/schema/def_ref.hpp"

#include <algorithm>
#include <cstdint>
#include <span>
#include <vector>
#include <cstddef>

namespace serakki::skb3::value {
class Value;
}

namespace neon {

class Config {
  public:
    static Config compile(serakki::skb3::value::Value config_val);

    [[nodiscard]] const StartConfig &start() const noexcept { return start_; }
    [[nodiscard]] std::span<const serakki::uid::Uid> counter_uids() const noexcept { return counter_uids_; }
    [[nodiscard]] std::span<const serakki::uid::Uid> group_uids() const noexcept { return group_uids_; }
    [[nodiscard]] std::span<const ItemDef> items() const noexcept { return items_; }
    [[nodiscard]] std::span<const serakki::space::Definition> spaces() const noexcept { return spaces_; }
    [[nodiscard]] std::span<const serakki::atmosphere::Definition> atmospheres() const noexcept { return atmospheres_; }
    [[nodiscard]] std::span<const serakki::recipe::Recipe> recipes() const noexcept { return recipes_; }
    [[nodiscard]] serakki::uid::Uid default_playlist_uid() const noexcept { return default_playlist_uid_; }

    [[nodiscard]] DefIdx find_counter(serakki::uid::Uid uid) const noexcept {
        const auto *p = counter_by_uid_.find(uid);
        return p ? *p : kNoDef;
    }
    [[nodiscard]] DefIdx find_group(serakki::uid::Uid uid) const noexcept {
        const auto *p = group_by_uid_.find(uid);
        return p ? *p : kNoDef;
    }
    [[nodiscard]] DefIdx find_item(serakki::uid::Uid uid) const noexcept {
        const auto *p = item_by_uid_.find(uid);
        return p ? *p : kNoDef;
    }
    [[nodiscard]] DefIdx find_space(serakki::uid::Uid uid) const noexcept {
        const auto *p = space_by_uid_.find(uid);
        return p ? *p : kNoDef;
    }
    [[nodiscard]] DefIdx find_atmosphere(serakki::uid::Uid uid) const noexcept {
        const auto *index = atmosphere_by_uid_.find(uid);
        return index ? *index : kNoDef;
    }
    [[nodiscard]] DefIdx find_playlist(serakki::uid::Uid uid) const noexcept {
        const auto *p = playlist_by_uid_.find(uid);
        return p ? *p : kNoDef;
    }

    [[nodiscard]] const ItemDef &item(DefIdx i) const noexcept { return items_[i]; }
    [[nodiscard]] const serakki::space::Definition &space(DefIdx i) const noexcept { return spaces_[i]; }
    [[nodiscard]] const serakki::atmosphere::Definition &atmosphere(DefIdx i) const noexcept { return atmospheres_[i]; }
    [[nodiscard]] const serakki::recipe::Recipe &recipe(DefIdx i) const noexcept { return recipes_[i]; }
    [[nodiscard]] const CondProgram &condition(DefIdx i) const noexcept { return cond_programs_[i]; }

    [[nodiscard]] DefIdx find_condition(DefIdx item_idx, serakki::uid::Uid cond_uid) const noexcept {
        const auto *p = cond_by_uid_.find(cond_uid);
        if (!p) return kNoDef;
        return cond_programs_[*p].owner_item == item_idx ? *p : kNoDef;
    }

    [[nodiscard]] DefIdx find_recipe(DefIdx item_idx, serakki::uid::Uid recipe_uid) const noexcept {
        const auto *p = recipe_by_uid_.find(recipe_uid);
        if (!p) return kNoDef;
        return recipes_[*p].owner_item == item_idx ? *p : kNoDef;
    }

    [[nodiscard]] std::span<const CondInstr> cond_code(Slice s) const noexcept {
        return std::span<const CondInstr>(cond_code_).subspan(s.begin, s.count);
    }
    [[nodiscard]] std::span<const CondProbe> cond_probes(Slice s) const noexcept {
        return std::span<const CondProbe>(cond_probes_).subspan(s.begin, s.count);
    }
    [[nodiscard]] std::span<const CounterPrereq> cond_prereqs(Slice s) const noexcept {
        return std::span<const CounterPrereq>(cond_prereqs_).subspan(s.begin, s.count);
    }
    [[nodiscard]] const CondOperand &cond_operand(std::uint32_t i) const noexcept {
        return cond_operands_[i];
    }
    [[nodiscard]] std::span<const PatternCell> pattern_cells(Slice s) const noexcept {
        return std::span<const PatternCell>(pattern_cells_).subspan(s.begin, s.count);
    }

    [[nodiscard]] const OutcomeProgram &outcome(std::uint32_t i) const noexcept {
        return outcome_programs_[i];
    }
    [[nodiscard]] std::span<const ChoiceBranch> choices(Slice s) const noexcept {
        return std::span<const ChoiceBranch>(choices_).subspan(s.begin, s.count);
    }
    [[nodiscard]] std::span<const ChanceGroup> chances(Slice s) const noexcept {
        return std::span<const ChanceGroup>(chances_).subspan(s.begin, s.count);
    }
    [[nodiscard]] std::span<const EffectInstr> effects(Slice s) const noexcept {
        return std::span<const EffectInstr>(effects_).subspan(s.begin, s.count);
    }

    /* A named selector supplies an admitted index into its definition catalog. */
    [[nodiscard]] bool matches_bound(DefIdx item_idx, serakki::selector::Kind kind, DefIdx selector_idx) const noexcept {
        switch (kind) {
        case serakki::selector::Kind::any:
            return true;
        case serakki::selector::Kind::item:
            return selector_idx == item_idx;
        case serakki::selector::Kind::group: {
            const auto &item = items_[item_idx];
            if (selector_idx < 64)
                return (item.group_mask64 & (std::uint64_t{1} << selector_idx)) != 0;
            return std::ranges::binary_search(item.sorted_group_idxs, selector_idx);
        }
        }
        return false;
    }

    [[nodiscard]] bool matches(DefIdx item_idx, const serakki::selector::Selector &sel) const noexcept {
        if (sel.kind == serakki::selector::Kind::any) return true;
        return sel.target.found() && matches_bound(item_idx, sel.kind, sel.target.idx);
    }

    [[nodiscard]] InteractionHit lookup_interaction(DefIdx dragged, DefIdx target) const noexcept {
        if (!interaction_table_.empty()) {
            return interaction_table_[static_cast<std::size_t>(dragged) * items_.size() + target];
        }
        return compute_interaction_hit(dragged, target);
    }

    [[nodiscard]] std::uint32_t total_interval_slots() const noexcept {
        return total_interval_slots_;
    }

  private:
    friend struct ConfigBuilder;

    [[nodiscard]] InteractionHit compute_interaction_hit(DefIdx dragged, DefIdx target) const noexcept;

    StartConfig start_{};
    std::vector<serakki::uid::Uid> counter_uids_;
    std::vector<serakki::uid::Uid> group_uids_;
    std::vector<serakki::uid::Uid> playlist_uids_;
    serakki::uid::Uid default_playlist_uid_ = 0;

    std::vector<ItemDef> items_;
    std::vector<serakki::space::Definition> spaces_;
    std::vector<serakki::atmosphere::Definition> atmospheres_;
    std::vector<serakki::recipe::Recipe> recipes_;
    std::vector<CondProgram> cond_programs_;

    FlatMap<serakki::uid::Uid, DefIdx> counter_by_uid_;
    FlatMap<serakki::uid::Uid, DefIdx> group_by_uid_;
    FlatMap<serakki::uid::Uid, DefIdx> item_by_uid_;
    FlatMap<serakki::uid::Uid, DefIdx> space_by_uid_;
    FlatMap<serakki::uid::Uid, DefIdx> atmosphere_by_uid_;
    FlatMap<serakki::uid::Uid, DefIdx> playlist_by_uid_;
    FlatMap<serakki::uid::Uid, DefIdx> cond_by_uid_;
    FlatMap<serakki::uid::Uid, DefIdx> recipe_by_uid_;

    std::vector<CondInstr> cond_code_;
    std::vector<CondProbe> cond_probes_;
    std::vector<CounterPrereq> cond_prereqs_;
    std::vector<CondOperand> cond_operands_;
    std::vector<PatternCell> pattern_cells_;

    std::vector<OutcomeProgram> outcome_programs_;
    std::vector<ChoiceBranch> choices_;
    std::vector<ChanceGroup> chances_;
    std::vector<EffectInstr> effects_;

    std::vector<InteractionHit> interaction_table_;
    std::uint32_t total_interval_slots_ = 0;
};

} // namespace neon
