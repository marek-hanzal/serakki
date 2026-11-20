#pragma once

#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"

#include <string_view>
#include <unordered_set>
#include <cstdint>

namespace neon {
class Skb2Val;

struct ConfigBuilder {
    Config &out;
    std::unordered_set<DefUid> owned_uids;

    void own_uid(DefUid uid);

    static std::uint64_t read_u64(Skb2Val v);
    static DefUid read_uid(Skb2Val v);
    static DefUid read_uid_key(std::string_view key);
    static DefUid read_opt_uid(Skb2Val obj, std::string_view key, bool null_ok = false);
    static Reach read_reach(Skb2Val v, bool allow_world);

    [[nodiscard]] DefRef ref_item(DefUid uid) const noexcept { return {uid, out.find_item(uid)}; }
    [[nodiscard]] DefRef ref_space(DefUid uid) const noexcept { return {uid, out.find_space(uid)}; }
    [[nodiscard]] DefRef ref_counter(DefUid uid) const noexcept {
        return {uid, out.find_counter(uid)};
    }
    [[nodiscard]] DefRef ref_group(DefUid uid) const noexcept { return {uid, out.find_group(uid)}; }
    [[nodiscard]] DefRef ref_atmo(DefUid uid) const noexcept {
        return {uid, out.find_atmosphere(uid)};
    }
    [[nodiscard]] DefRef ref_playlist(DefUid uid) const noexcept {
        return {uid, out.find_playlist(uid)};
    }
    [[nodiscard]] DefRef ref_cond(DefUid uid) const noexcept {
        const auto *p = out.cond_by_uid_.find(uid);
        return {uid, p ? *p : kNoDef};
    }

    Selector read_selector(Skb2Val v) const;
    QuerySpec read_query(Skb2Val v, bool allow_world) const;

    std::uint32_t add_fault(DeferredFault f);
    CondProgram compile_condition(DefIdx owner_item, Skb2Val cond_val);
    std::uint32_t compile_outcome(Skb2Val plan_val, bool with_available, bool allow_move);
    void build_interaction_table();
};

} // namespace neon
