// long-file: 543 lines; lowers one SKB3 CoreGameConfig into immutable definitions and indexes in dependency order.
#include "skb3-value/schema/value.hpp"
#include "config/config_builder.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "error/failure.hpp"
#include "clock/fn/admit.hpp"
#include "clock/schema/clock.hpp"
#include "counter/constant/bound_flags.hpp"
#include "counter/fn/admit.hpp"
#include "counter/fn/contains.hpp"
#include "counter/schema/bounds.hpp"
#include "counter/schema/value.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "location/schema/location.hpp"
#include "uid/schema/uid.hpp"

#include <algorithm>
#include <array>
#include <charconv>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <limits>
#include <optional>
#include <string>
#include <string_view>
#include <system_error>
#include <unordered_set>
#include <utility>
#include <vector>

namespace neon {

using serakki::skb3::value::Value;

using serakki::uid::Uid;

namespace {

[[noreturn]] void bad_cfg(const char *msg) {
    throw Failure(WireErrorCode::invalid_message, msg);
}

} // namespace

void ConfigBuilder::own_uid(Uid uid) {
    if (!owned_uids.insert(uid).second) bad_cfg("Owned AuthorUID definitions must be globally unique.");
}

std::uint64_t ConfigBuilder::read_u64(Value v) {
    if (!v.is_integer()) bad_cfg("Expected safe integer.");
    const auto value = v.as_integer();
    if (value < 0) bad_cfg("Safe integer out of range.");
    return static_cast<std::uint64_t>(value);
}

Uid ConfigBuilder::read_uid(Value v) {
    if (!v.is_integer()) bad_cfg("Expected u32 UID.");
    const auto value = v.as_integer();
    if (value < 1 || value > std::numeric_limits<Uid>::max()) bad_cfg("Author UID out of range.");
    return static_cast<Uid>(value);
}

Uid ConfigBuilder::read_uid_key(std::string_view key) {
    Uid uid = 0;
    const auto [ptr, ec] = std::from_chars(key.data(), key.data() + key.size(), uid);
    if (key.empty() || key.front() == '0' || ec != std::errc{} || ptr != key.data() + key.size() ||
        uid == 0)
        bad_cfg("Record UID key is not canonical decimal.");
    return uid;
}

Uid ConfigBuilder::read_opt_uid(Value obj, std::string_view key, bool null_ok) {
    const auto f = obj.find(key);
    if (!f || (null_ok && f->is_null())) return 0;
    return read_uid(*f);
}

Reach ConfigBuilder::read_reach(Value v, bool allow_world) {
    const auto s = v.as_string();
    if (s == "any") return Reach::board;
    if (s == "self") return Reach::self;
    if (s == "close") return Reach::adjacent;
    if (s == "near-close") return Reach::adjacent_or_two;
    if (s == "near") return Reach::two;
    if (s == "far") return Reach::away;
    if (allow_world && s == "spaces") return Reach::world;
    bad_cfg("Invalid query distance.");
}

Selector ConfigBuilder::read_selector(Value v) const {
    const auto k = v.at("type").as_string();
    if (k == "any") return {SelectorKind::any, {}};
    if (k == "item") return {SelectorKind::item, ref_item(read_uid(v.at("itemUid")))};
    if (k == "group") return {SelectorKind::group, ref_group(read_uid(v.at("groupUid")))};
    bad_cfg("Invalid selector type.");
}

QuerySpec ConfigBuilder::read_query(Value v, bool allow_world) const {
    return {read_selector(v.at("selector")), read_reach(v.at("distance"), allow_world)};
}

InteractionHit Config::compute_interaction_hit(DefIdx dragged, DefIdx target) const noexcept {
    const auto &src_rules = items_[dragged].interactions;
    for (std::uint32_t i = 0; i < src_rules.size(); ++i) {
        const auto &header = src_rules[i].header;
        if (header.on == ContactOn::apply && matches(target, header.selector)) {
            return {InteractionHit::kApply, i};
        }
    }
    const auto &dst_rules = items_[target].interactions;
    for (std::uint32_t i = 0; i < dst_rules.size(); ++i) {
        const auto &header = dst_rules[i].header;
        if (header.on == ContactOn::receive && matches(dragged, header.selector)) {
            return {InteractionHit::kReceive, i};
        }
    }
    return {InteractionHit::kNone, 0};
}

void ConfigBuilder::build_interaction_table() {
    const std::size_t n = out.items_.size();
    if (n == 0 || n > 512) return;
    out.interaction_table_.resize(n * n);
    for (DefIdx d = 0; d < n; ++d) {
        for (DefIdx t = 0; t < n; ++t) {
            out.interaction_table_[static_cast<std::size_t>(d) * n + t] =
                out.compute_interaction_hit(d, t);
        }
    }
}

Config Config::compile(Value cfg) {
    if (!cfg.is_object()) bad_cfg("Config must be an object.");
    Config out;
    ConfigBuilder b{out, {}, {}};

    if (const auto cs = cfg.find("counters")) {
        if (!cs->is_array()) bad_cfg("counters must be array.");
        out.counter_uids_.reserve(cs->size());
        out.counter_by_uid_.reserve(cs->size());
        for (const auto entry : *cs) {
            const Uid uid = b.read_uid(entry.at("uid"));
            b.own_uid(uid);
            const auto idx = static_cast<DefIdx>(out.counter_uids_.size());
            out.counter_uids_.push_back(uid);
            out.counter_by_uid_.insert_or_assign(uid, idx);
        }
    }

    if (const auto gs = cfg.find("groups")) {
        if (!gs->is_array()) bad_cfg("groups must be array.");
        out.group_uids_.reserve(gs->size());
        out.group_by_uid_.reserve(gs->size());
        for (const auto entry : *gs) {
            const Uid uid = b.read_uid(entry.at("uid"));
            b.own_uid(uid);
            const auto idx = static_cast<DefIdx>(out.group_uids_.size());
            out.group_uids_.push_back(uid);
            out.group_by_uid_.insert_or_assign(uid, idx);
        }
    }

    if (const auto as = cfg.find("atmospheres")) {
        if (!as->is_array()) bad_cfg("atmospheres must be array.");
        out.atmospheres_.reserve(as->size());
        out.atmo_by_uid_.reserve(as->size());
        for (const auto entry : *as) {
            AtmosphereDef def;
            def.uid = b.read_uid(entry.at("uid"));
            b.own_uid(def.uid);
            def.idx = static_cast<DefIdx>(out.atmospheres_.size());
            if (const auto lighting = entry.find("lighting")) {
                if (const auto phases = lighting->find("phases")) {
                    if (!phases->is_array()) bad_cfg("atmosphere phases must be array.");
                    def.phases.reserve(phases->size());
                    for (const auto ph : *phases) {
                        const Uid puid = b.read_uid(ph.at("uid"));
                        b.own_uid(puid);
                        const auto t = serakki::clock::admit(ph.at("timeOfDayMs").as_integer());
                        if (!t) bad_cfg("Atmosphere phase time invalid.");
                        def.phases.push_back({puid, *t});
                    }
                    std::ranges::stable_sort(def.phases, {}, [](const AtmoPhaseDef &p) {
                        return p.time.milliseconds;
                    });
                }
            }
            out.atmo_by_uid_.insert_or_assign(def.uid, def.idx);
            out.atmospheres_.push_back(std::move(def));
        }
    }

    if (const auto music = cfg.find("music"); music && !music->is_null()) {
        if (!music->is_object()) bad_cfg("music must be object.");
        if (const auto pls = music->find("playlists")) {
            if (!pls->is_object()) bad_cfg("music.playlists must be object.");
            out.playlist_uids_.reserve(pls->size());
            out.playlist_by_uid_.reserve(pls->size());
            for (const auto entry : *pls) {
                const Uid uid = b.read_uid_key(entry.key());
                b.own_uid(uid);
                const auto idx = static_cast<DefIdx>(out.playlist_uids_.size());
                out.playlist_uids_.push_back(uid);
                out.playlist_by_uid_.insert_or_assign(uid, idx);
            }
        }
        const Uid default_playlist_uid = b.read_opt_uid(*music, "defaultPlaylistUid", true);
        if (default_playlist_uid != 0 && out.find_playlist(default_playlist_uid) == kNoDef)
            bad_cfg("Default playlist definition is missing.");
        out.default_playlist_uid_ = default_playlist_uid;
    }

    const auto items_obj = cfg.at("items");
    if (!items_obj.is_object()) bad_cfg("items must be object.");
    out.items_.reserve(items_obj.size());
    out.item_by_uid_.reserve(items_obj.size());
    std::vector<Value> item_vals;
    item_vals.reserve(items_obj.size());
    for (const auto entry : items_obj) {
        const Uid key_uid = b.read_uid_key(entry.key());
        const Uid body_uid = b.read_uid(entry.at("uid"));
        if (key_uid != body_uid) bad_cfg("Item record key must equal item.uid.");
        b.own_uid(body_uid);
        ItemDef def;
        def.uid = body_uid;
        def.idx = static_cast<DefIdx>(out.items_.size());
        out.item_by_uid_.insert_or_assign(def.uid, def.idx);
        out.items_.push_back(std::move(def));
        item_vals.push_back(entry);
    }

    const auto spaces_arr = cfg.at("spaces");
    if (!spaces_arr.is_array()) bad_cfg("spaces must be array.");
    out.spaces_.reserve(spaces_arr.size());
    out.space_by_uid_.reserve(spaces_arr.size());
    std::vector<Value> space_vals;
    space_vals.reserve(spaces_arr.size());
    for (const auto entry : spaces_arr) {
        SpaceDef def;
        def.uid = b.read_uid(entry.at("uid"));
        b.own_uid(def.uid);
        def.idx = static_cast<DefIdx>(out.spaces_.size());
        out.space_by_uid_.insert_or_assign(def.uid, def.idx);
        out.spaces_.push_back(std::move(def));
        space_vals.push_back(entry);
    }

    {
        const auto st = cfg.at("start");
        if (!st.is_object()) bad_cfg("start must be object.");
        const auto t = serakki::clock::admit(st.at("timeOfDayMs").as_integer());
        if (!t) bad_cfg("start.timeOfDayMs invalid.");
        out.start_.time = *t;
        out.start_.current_space = b.ref_space(b.read_uid(st.at("currentSpaceUid")));
        const auto init_arr = st.at("initialSpaceUids");
        if (!init_arr.is_array()) bad_cfg("start.initialSpaceUids must be array.");
        out.start_.initial_spaces.reserve(init_arr.size());
        std::unordered_set<Uid> seen_init;
        for (const auto s : init_arr) {
            const DefRef r = b.ref_space(b.read_uid(s));
            if (!r.found() || !seen_init.insert(r.uid).second) {
                throw Failure(WireErrorCode::invalid_runtime, "Initial Space UIDs are invalid or repeated.");
            }
            out.start_.initial_spaces.push_back(r);
        }
        if (!seen_init.contains(out.start_.current_space.uid)) {
            throw Failure(WireErrorCode::invalid_runtime, "Current Space UID must be among initial Spaces.");
        }
    }

    for (DefIdx si = 0; si < out.spaces_.size(); ++si) {
        auto &sp = out.spaces_[si];
        const auto v = space_vals[si];
        const auto w = b.read_u64(v.at("width"));
        const auto h = b.read_u64(v.at("height"));
        if (w < 1 || w > kMaxBoardDim || h < 1 || h > kMaxBoardDim)
            bad_cfg("Space dimensions out of bounds.");
        sp.width = static_cast<std::uint8_t>(w);
        sp.height = static_cast<std::uint8_t>(h);
        const std::uint64_t row_mask = w == 64 ? ~std::uint64_t{0} : ((std::uint64_t{1} << w) - 1);
        for (std::uint8_t y = 0; y < sp.height; ++y) sp.enabled_rows[y] = row_mask;

        if (const auto mask = v.find("mask")) {
            if (!mask->is_array()) bad_cfg("space.mask must be array.");
            sp.disabled_mask.reserve(mask->size());
            for (const auto cell : *mask) {
                const auto x = b.read_u64(cell.at("x"));
                const auto y = b.read_u64(cell.at("y"));
                if (x >= sp.width || y >= sp.height) bad_cfg("Disabled mask cell out of bounds.");
                if ((sp.enabled_rows[y] & (std::uint64_t{1} << x)) == 0)
                    bad_cfg("Duplicate disabled mask cell.");
                sp.enabled_rows[y] &= ~(std::uint64_t{1} << x);
                sp.disabled_mask.push_back({x, y});
            }
        }
        for (std::uint8_t y = 0; y < sp.height; ++y) {
            for (std::uint8_t x = 0; x < sp.width; ++x) {
                if (sp.enabled_rows[y] & (std::uint64_t{1} << x)) sp.enabled_cells.push_back({x, y});
            }
        }
        if (sp.enabled_cells.empty()) bad_cfg("Space must have at least one enabled cell.");

        const Uid atmo_uid = b.read_opt_uid(v, "atmosphereUid", true);
        if (atmo_uid != 0) {
            sp.atmosphere = b.ref_atmo(atmo_uid);
            if (!sp.atmosphere.found()) bad_cfg("Space Atmosphere definition is missing.");
        }

        if (const auto board = v.find("board")) {
            if (!board->is_array()) bad_cfg("space.board must be array.");
            std::array<std::uint64_t, 64> occ{};
            sp.initial_board.reserve(board->size());
            for (const auto entry : *board) {
                const auto x = b.read_u64(entry.at("x"));
                const auto y = b.read_u64(entry.at("y"));
                const DefIdx item_idx = out.find_item(b.read_uid(entry.at("itemUid")));
                if (item_idx == kNoDef) bad_cfg("Initial Board Item definition is missing.");
                if (!sp.contains(x, y)) bad_cfg("Initial Board cell is outside the enabled layout.");
                const std::uint64_t bit = std::uint64_t{1} << x;
                if (occ[y] & bit) bad_cfg("Initial Board cell is occupied more than once.");
                occ[y] |= bit;
                sp.initial_board.push_back({item_idx, x, y});
            }
        }
    }

    for (DefIdx ii = 0; ii < out.items_.size(); ++ii) {
        const auto v = item_vals[ii];
        if (const auto conds = v.find("conditions")) {
            if (!conds->is_array()) bad_cfg("item.conditions must be array.");
            for (const auto cval : *conds) {
                const Uid cuid = b.read_uid(cval.at("uid"));
                b.own_uid(cuid);
                const auto cidx = static_cast<DefIdx>(out.cond_programs_.size());
                out.cond_by_uid_.insert_or_assign(cuid, cidx);
                out.items_[ii].conditions.push_back(cidx);
                out.cond_programs_.push_back(b.compile_condition(ii, cval));
            }
        }
    }

    /* Rule groups share the project UID pool with the remaining definitions. */
    b.owned_uids.insert(b.rule_group_uids.begin(), b.rule_group_uids.end());

    for (DefIdx ii = 0; ii < out.items_.size(); ++ii) {
        auto &item = out.items_[ii];
        const auto v = item_vals[ii];

        const auto ui = v.at("ui").as_string();
        if (ui == "detail")
            item.ui = ItemUi::detail;
        else if (ui == "action")
            item.ui = ItemUi::action;
        else if (ui == "production")
            item.ui = ItemUi::production;
        else
            bad_cfg("Invalid item.ui.");

        const auto trigger = v.at("trigger").as_string();
        if (trigger == "open")
            item.trigger = ItemTrigger::open;
        else if (trigger == "action")
            item.trigger = ItemTrigger::action;
        else
            bad_cfg("Invalid item.trigger.");

        const auto artwork = v.at("artwork");
        item.artwork.material_uid = b.read_uid(artwork.at("materialUid"));
        if (const auto alternatives = artwork.find("alternatives")) {
            if (!alternatives->is_array()) bad_cfg("artwork.alternatives must be array.");
            item.artwork.alternatives.reserve(alternatives->size());
            for (const auto alternative : *alternatives) {
                const Uid condition_uid = b.read_uid(alternative.at("conditionUid"));
                const DefIdx condition_idx = out.find_condition(ii, condition_uid);
                if (condition_idx == kNoDef)
                    bad_cfg("Artwork alternative must reference a Condition of its Item.");
                item.artwork.alternatives.push_back({condition_idx, b.read_uid(alternative.at("materialUid"))});
            }
        }

        if (const auto groups = v.find("groups")) {
            if (!groups->is_array()) bad_cfg("item.groups must be array.");
            item.sorted_group_idxs.reserve(groups->size());
            for (const auto group : *groups) {
                const DefIdx group_idx = out.find_group(b.read_uid(group));
                if (group_idx == kNoDef) bad_cfg("Item references a missing Group.");
                item.sorted_group_idxs.push_back(group_idx);
                if (group_idx < 64) item.group_mask64 |= std::uint64_t{1} << group_idx;
            }
            std::ranges::sort(item.sorted_group_idxs);
            if (std::ranges::adjacent_find(item.sorted_group_idxs) != item.sorted_group_idxs.end())
                bad_cfg("Item Group memberships must be unique.");
        }

        if (const auto cnts = v.find("counters")) {
            if (!cnts->is_array()) bad_cfg("item.counters must be array.");
            for (const auto c : *cnts) {
                const DefRef cref = b.ref_counter(b.read_uid(c.at("uid")));
                if (!cref.found()) bad_cfg("Initial Counter definition is missing.");
                const auto initial = serakki::counter::admit(c.at("initial").as_integer());
                if (!initial) bad_cfg("Invalid initial counter.");
                serakki::counter::Bounds bounds{};
                if (const auto minimum = c.find("min")) {
                    const auto limit = serakki::counter::admit(minimum->as_integer());
                    if (!limit) bad_cfg("Invalid counter min.");
                    bounds.minimum = limit->units;
                    bounds.mask |= serakki::counter::kHasMin;
                }
                if (const auto maximum = c.find("max")) {
                    const auto limit = serakki::counter::admit(maximum->as_integer());
                    if (!limit) bad_cfg("Invalid counter max.");
                    bounds.maximum = limit->units;
                    bounds.mask |= serakki::counter::kHasMax;
                }
                if (!serakki::counter::contains(bounds, *initial)) bad_cfg("Initial Counter value or bounds are invalid.");
                item.initial_counters.push_back({cref, {*initial, bounds}});
            }
            const auto counter_uid = [](const InitialCounterDef &entry) { return entry.counter.uid; };
            std::ranges::sort(item.initial_counters, {}, counter_uid);
            if (std::ranges::adjacent_find(item.initial_counters, {}, counter_uid) != item.initial_counters.end())
                bad_cfg("Initial Counter UIDs must be unique within an Item.");
        }

        if (const auto prod = v.find("production"); prod && !prod->is_null()) {
            if (const auto lines = prod->find("lines")) {
                if (!lines->is_array()) bad_cfg("production.lines must be array.");
                for (const auto lv : *lines) {
                    RecipeDef r;
                    r.uid = b.read_uid(lv.at("uid"));
                    b.own_uid(r.uid);
                    r.owner_item = ii;
                    r.runtime_ms = b.read_u64(lv.at("runtimeMs"));
                    const auto read_recipe_gate = [&](std::string_view field) {
                        const Uid uid = b.read_opt_uid(lv, field);
                        if (uid == 0) return kNoDef;
                        const DefIdx index = out.find_condition(ii, uid);
                        if (index == kNoDef) bad_cfg("Recipe gate must reference a Condition of its Item.");
                        return index;
                    };
                    r.available_idx = read_recipe_gate("available");
                    r.run_while_idx = read_recipe_gate("runWhile");
                    r.visible_idx = read_recipe_gate("visible");
                    if (const auto uif = lv.find("ui")) {
                        r.simple_ui = (uif->as_string() == "simple");
                    }
                    const auto inp = lv.at("input");
                    if (!inp.is_array()) bad_cfg("line.input must be array.");
                    r.materials.reserve(inp.size());
                    for (const auto m : inp) {
                        if (m.at("type").as_string() != "materials")
                            bad_cfg("Unsupported production input type.");
                        const auto quantity = b.read_u64(m.at("quantity"));
                        if (quantity == 0) bad_cfg("Material quantity must be positive.");
                        const auto query = b.read_query(m.at("query"), false);
                        if (query.selector.kind != SelectorKind::any && !query.selector.target.found())
                            bad_cfg("Material selector definition is missing.");
                        r.materials.push_back({
                            .quantity = quantity,
                            .selector_idx = query.selector.target.idx,
                            .selector_kind = query.selector.kind,
                            .reach = query.reach,
                        });
                    }
                    r.outcome = b.compile_outcome(lv.at("outcome"), ConfigBuilder::OutcomeOwner::production, ii);
                    const auto ridx = static_cast<DefIdx>(out.recipes_.size());
                    out.recipe_by_uid_.insert_or_assign(r.uid, ridx);
                    item.recipes.push_back(ridx);
                    out.recipes_.push_back(std::move(r));
                }
            }
        }

        if ((item.ui == ItemUi::action || item.trigger == ItemTrigger::action) && item.recipes.size() != 1)
            bad_cfg("Item action UI or trigger requires exactly one Recipe.");

        if (const auto ints = v.find("interactions"); ints && !ints->is_null()) {
            if (!ints->is_array()) bad_cfg("item.interactions must be array.");
            item.interactions.reserve(ints->size());
            for (const auto iv : *ints) {
                InteractionDef interaction;
                auto &header = interaction.header;
                header.uid = b.read_uid(iv.at("uid"));
                b.own_uid(header.uid);
                const auto on = iv.at("on").as_string();
                if (on == "apply")
                    header.on = ContactOn::apply;
                else if (on == "receive")
                    header.on = ContactOn::receive;
                else
                    bad_cfg("Invalid interaction.on.");
                header.selector = b.read_selector(iv.at("selector"));
                if (header.selector.kind != SelectorKind::any && !header.selector.target.found())
                    bad_cfg("Interaction selector definition is missing.");
                if (const auto dragged = iv.find("dragged"); dragged && !dragged->is_null())
                    interaction.dragged = b.compile_outcome(*dragged, ConfigBuilder::OutcomeOwner::interaction, ii);
                if (const auto receiver = iv.find("receiver"); receiver && !receiver->is_null())
                    interaction.receiver = b.compile_outcome(*receiver, ConfigBuilder::OutcomeOwner::interaction, ii);
                item.interactions.push_back(std::move(interaction));
            }
        }
    }

    /*
     * Lower Intervals against the complete catalog.
     * The undo journal stores the zero-based receipt slot in 16 bits.
     */
    constexpr std::uint32_t max_intervals = std::uint32_t{std::numeric_limits<std::uint16_t>::max()} + 1;
    for (DefIdx item_index = 0; item_index < out.items_.size(); ++item_index) {
        const auto intervals = item_vals[item_index].find("interval");
        if (!intervals) continue;
        if (!intervals->is_array() || intervals->size() == 0)
            bad_cfg("item.interval must be a nonempty array.");
        if (intervals->size() > max_intervals)
            bad_cfg("Item has more Interval definitions than the undo journal can address.");
        auto &item = out.items_[item_index];
        item.intervals.reserve(intervals->size());
        item.interval_receipts.reserve(intervals->size());
        for (const auto interval : *intervals) {
            const Uid uid = b.read_uid(interval.at("uid"));
            b.own_uid(uid);
            const auto period = b.read_u64(interval.at("intervalMs"));
            if (period < kStepMs) bad_cfg("Interval period is shorter than one simulation step.");
            const auto outcome = b.compile_outcome(interval, ConfigBuilder::OutcomeOwner::interval, item_index);
            item.interval_receipts.push_back(static_cast<std::uint32_t>(item.intervals.size()));
            item.intervals.push_back(IntervalDef{uid, period, outcome});
        }
        std::ranges::sort(item.interval_receipts, [&](std::uint32_t left, std::uint32_t right) {
            return item.intervals[left].uid < item.intervals[right].uid;
        });
        for (std::uint32_t slot = 0; slot < item.interval_receipts.size(); ++slot)
            item.intervals[item.interval_receipts[slot]].receipt_slot = static_cast<std::uint16_t>(slot);
        out.total_interval_slots_ = std::max(out.total_interval_slots_, intervals->size());
    }

    b.build_interaction_table();
    return out;
}

} // namespace neon
