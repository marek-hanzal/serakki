#pragma once

#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "uid/schema/uid.hpp"

#include <string_view>
#include <unordered_set>
#include <cstdint>
#include <vector>

namespace neon {
class Skb3Val;

struct ConfigBuilder {
    enum class OutcomeOwner { production, interval, interaction };

    Config &out;
    std::unordered_set<serakki::uid::Uid> owned_uids;
    std::vector<serakki::uid::Uid> rule_group_uids;

    void own_uid(serakki::uid::Uid uid);

    static std::uint64_t read_u64(Skb3Val v);
    static serakki::uid::Uid read_uid(Skb3Val v);
    static serakki::uid::Uid read_uid_key(std::string_view key);
    static serakki::uid::Uid read_opt_uid(Skb3Val obj, std::string_view key, bool null_ok = false);
    static Reach read_reach(Skb3Val v, bool allow_world);

    [[nodiscard]] DefRef ref_item(serakki::uid::Uid uid) const noexcept { return {uid, out.find_item(uid)}; }
    [[nodiscard]] DefRef ref_space(serakki::uid::Uid uid) const noexcept { return {uid, out.find_space(uid)}; }
    [[nodiscard]] DefRef ref_counter(serakki::uid::Uid uid) const noexcept {
        return {uid, out.find_counter(uid)};
    }
    [[nodiscard]] DefRef ref_group(serakki::uid::Uid uid) const noexcept { return {uid, out.find_group(uid)}; }
    [[nodiscard]] DefRef ref_atmo(serakki::uid::Uid uid) const noexcept {
        return {uid, out.find_atmosphere(uid)};
    }
    [[nodiscard]] DefRef ref_playlist(serakki::uid::Uid uid) const noexcept {
        return {uid, out.find_playlist(uid)};
    }
    [[nodiscard]] DefRef ref_cond(serakki::uid::Uid uid) const noexcept {
        const auto *p = out.cond_by_uid_.find(uid);
        return {uid, p ? *p : kNoDef};
    }

    Selector read_selector(Skb3Val v) const;
    QuerySpec read_query(Skb3Val v, bool allow_world) const;

    std::uint32_t add_fault(DeferredFault f);
    CondProgram compile_condition(DefIdx owner_item, Skb3Val cond_val);
    std::uint32_t compile_outcome(Skb3Val plan_val, OutcomeOwner owner, DefIdx owner_item);
    void build_interaction_table();
};

} // namespace neon
