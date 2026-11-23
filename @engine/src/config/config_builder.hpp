#pragma once

#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "uid/schema/uid.hpp"
#include "definition/schema/def_ref.hpp"

#include <string_view>
#include <unordered_set>
#include <cstdint>
#include <vector>

namespace serakki::skb3::value {
class Value;
}

namespace serakki::recipe {
struct Recipe;
}

namespace neon {

struct ConfigBuilder {
    enum class OutcomeOwner { production, interval, interaction };

    Config &out;
    std::unordered_set<serakki::uid::Uid> owned_uids;
    std::vector<serakki::uid::Uid> rule_group_uids;

    void own_uid(serakki::uid::Uid uid);

    /* Stores a compiled Recipe and indexes its UID. The Item records the returned index. */
    [[nodiscard]] DefIdx register_recipe(serakki::recipe::Recipe &&recipe);

    static std::uint64_t read_u64(serakki::skb3::value::Value v);
    static serakki::uid::Uid read_uid(serakki::skb3::value::Value v);
    static serakki::uid::Uid read_uid_key(std::string_view key);
    static serakki::uid::Uid read_opt_uid(serakki::skb3::value::Value obj, std::string_view key, bool null_ok = false);

    [[nodiscard]] DefRef ref_item(serakki::uid::Uid uid) const noexcept { return {uid, out.find_item(uid)}; }
    [[nodiscard]] DefRef ref_space(serakki::uid::Uid uid) const noexcept { return {uid, out.find_space(uid)}; }
    [[nodiscard]] DefRef ref_counter(serakki::uid::Uid uid) const noexcept {
        return {uid, out.find_counter(uid)};
    }
    [[nodiscard]] DefRef ref_group(serakki::uid::Uid uid) const noexcept { return {uid, out.find_group(uid)}; }
    [[nodiscard]] DefRef ref_atmo(serakki::uid::Uid uid) const noexcept {
        return {uid, out.find_atmosphere(uid)};
    }
    [[nodiscard]] DefRef ref_cond(serakki::uid::Uid uid) const noexcept {
        const auto *p = out.cond_by_uid_.find(uid);
        return {uid, p ? *p : kNoDef};
    }

    CondProgram compile_condition(DefIdx owner_item, serakki::skb3::value::Value cond_val);
    std::uint32_t compile_outcome(serakki::skb3::value::Value plan_val, OutcomeOwner owner, DefIdx owner_item);
};

} // namespace neon
