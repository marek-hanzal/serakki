#include "condition/service/conditions.hpp"
#include "game_error/error/failure.hpp"

#include <stdexcept>

namespace {
using namespace serakki;
using Json = nlohmann::ordered_json;
void require(bool value, const char *message) {
    if (!value)
        throw std::runtime_error(message);
}
Json authored() {
    return Json::parse(R"({
      "items":{"1":{"ui":"detail","trigger":"open","groups":[20],
        "counters":[{"uid":10,"initial":5,"min":0,"max":10}],
        "conditions":[
          {"uid":30,"root":{"type":"counter","counterUid":10,"max":5}},
          {"uid":31,"root":{"type":"counter","counterUid":10,"min":7}},
          {"uid":32,"root":{"type":"group","uid":33,"operator":"and","children":[
            {"type":"counter","counterUid":10,"max":5},
            {"type":"range","query":{"selector":{"type":"any"},"distance":"any"},"max":0},
            {"type":"in-space","spaceUid":101},
            {"type":"atmosphere-phase","atmosphereUid":200,"phaseUid":202,"space":{"type":"origin"}}]}},
          {"uid":40,"root":{"type":"group","uid":41,"operator":"or","children":[
            {"type":"time","min":0,"max":1439},
            {"type":"counter","counterUid":10,"not":true},
            {"type":"counter","counterUid":11,"hasHint":true}]}},
          {"uid":50,"root":{"type":"counter","counterUid":999}},
          {"uid":51,"root":{"type":"group","uid":52,"operator":"or","children":[
            {"type":"time","min":0,"max":1439},
            {"type":"range","query":{"selector":{"type":"group","groupUid":999},"distance":"any"}}]}},
          {"uid":60,"root":{"type":"pattern","cells":[
            {"dx":0,"dy":0,"expect":{"type":"item","itemUid":1}},
            {"dx":1,"dy":0,"expect":"empty"}]}},
          {"uid":61,"root":{"type":"pattern","cells":[
            {"dx":0,"dy":0,"expect":{"type":"any"}},
            {"dx":1,"dy":0,"expect":"empty"}]}},
          {"uid":70,"root":{"type":"group","uid":71,"operator":"and","children":[
            {"type":"counter","counterUid":10,"min":9},
            {"type":"counter","counterUid":10,"min":8,"hasHint":true}]}},
          {"uid":80,"root":{"type":"range","query":{"selector":{"type":"group","groupUid":20},"distance":"far"},"min":1,"max":1}},
          {"uid":90,"root":{"type":"pattern","cells":[
            {"dx":0,"dy":0,"expect":{"type":"any"}},
            {"dx":1,"dy":0,"expect":{"type":"any"}},
            {"dx":-1,"dy":0,"expect":"empty"},{"dx":0,"dy":-1,"expect":"empty"}]}},
          {"uid":91,"root":{"type":"pattern","cells":[
            {"dx":0,"dy":0,"expect":{"type":"any"}},
            {"dx":-1,"dy":0,"expect":{"type":"any"}},
            {"dx":1,"dy":0,"expect":"empty"},{"dx":0,"dy":1,"expect":"empty"}]}},
          {"uid":92,"root":{"type":"pattern","cells":[
            {"dx":0,"dy":0,"expect":{"type":"group","groupUid":20}},
            {"dx":1,"dy":0,"expect":{"type":"item","itemUid":1}},
            {"dx":-1,"dy":0,"expect":"empty"},{"dx":0,"dy":-1,"expect":"empty"}]}},
          {"uid":93,"root":{"type":"pattern","cells":[
            {"dx":0,"dy":0,"expect":{"type":"group","groupUid":20}},
            {"dx":-1,"dy":0,"expect":{"type":"item","itemUid":1}},
            {"dx":1,"dy":0,"expect":"empty"},{"dx":0,"dy":1,"expect":"empty"}]}},
          {"uid":94,"root":{"type":"pattern","cells":[
            {"dx":1,"dy":0,"expect":"empty"},{"dx":1,"dy":0,"expect":{"type":"any"}}]}},
          {"uid":95,"root":{"type":"pattern","cells":[
            {"dx":1,"dy":0,"expect":{"type":"any"}},{"dx":1,"dy":0,"expect":"empty"}]}},
          {"uid":96,"root":{"type":"pattern","cells":[
            {"dx":1,"dy":0,"expect":{"type":"item","itemUid":2}},
            {"dx":1,"dy":0,"expect":{"type":"group","groupUid":20}}]}},
          {"uid":97,"root":{"type":"pattern","cells":[
            {"dx":1,"dy":0,"expect":{"type":"group","groupUid":20}},
            {"dx":1,"dy":0,"expect":{"type":"item","itemUid":2}}]}}
        ]},"2":{"ui":"detail","trigger":"open"}},
      "spaces":[
        {"uid":100,"width":4,"height":4,"mask":[{"x":1,"y":1}],"board":[],"atmosphereUid":200},
        {"uid":101,"width":3,"height":3,"board":[],"atmosphereUid":200},
        {"uid":102,"width":64,"height":64,"board":[],"atmosphereUid":200}],
      "counters":[{"uid":10},{"uid":11}],"groups":[{"uid":20}],
      "atmospheres":[{"uid":200,"lighting":{"phases":[{"uid":201,"time":0},{"uid":202,"time":800}]}}],
      "start":{"currentSpaceUid":100,"time":900,"initialSpaceUids":[100]}
    })");
}
} // namespace

// The new executor has no inherited proof of read-fence ownership or admission
// order. These observations distinguish pinned population, captured Self and
// context geometry, then protect non-Boolean prerequisites and hint selection.
void run_condition_tests() {
    Catalog catalog(authored());
    IdentityIssuer issuer;
    World world(catalog, issuer);
    Conditions conditions(catalog);
    const auto delta = CounterNumber::admit(2);
    if (!delta)
        throw std::runtime_error("Condition delta fixture is invalid");
    const CatalogReference author{1, catalog.item_slot(1)};
    Identity home = 0;
    ItemHandle owner;
    {
        UndoScope boot(world.memory());
        home = world.initialize_space(catalog.space_slot(100), 0);
        world.navigate(home);
        owner = world.create_item(author.slot, home, 0, 0);
        boot.commit();
    }
    const auto owner_id = world.read().item_id(owner);
    ReadFence population_fence(world.memory());
    const auto population = world.read(population_fence);
    UndoScope changes(world.memory());
    const auto inventory = world.initialize_space(catalog.space_slot(101), owner_id);
    const auto newborn = world.create_item(author.slot, inventory, 0, 0);
    const auto newborn_id = world.read().item_id(newborn);
    ReadFence self_fence(world.memory());
    const auto receipt = world.read(self_fence);
    require(world.change_counter(newborn, catalog.counter_slot(10), *delta),
            "Condition receipt setup failed");
    const auto later = Clock::admit(10);
    if (!later)
        throw std::runtime_error("Condition clock fixture is invalid");
    world.assign_time(*later);
    const FrameFacts newborn_frame{population,   SelfReceipt{receipt, newborn},
                                   newborn_id,   BoardLocation{inventory, 0, 0},
                                   world.read(), author};
    require(conditions.evaluate(32, newborn_frame).active,
            "A newborn must use captured Counter, pinned population/clock, and newly admitted "
            "context geometry");
    static_cast<void>(world.retire_item_tree(newborn));
    require(conditions.evaluate(32, newborn_frame).active,
            "Logical death in context must not replace the exact captured Self receipt");

    require(world.change_counter(owner, catalog.counter_slot(10), *delta),
            "Condition lazy subject setup failed");
    const FrameFacts owner_frame{population,   {},    owner_id, BoardLocation{home, 0, 0},
                                 world.read(), author};
    require(conditions.evaluate(30, owner_frame).active &&
                !conditions.evaluate(31, owner_frame).active,
            "Lazy Self must prefer the pinned population over a changed context receipt");
    require(
        !conditions.evaluate(70, owner_frame, false).has_hint &&
            conditions.evaluate(70, owner_frame, false).witness.rule_index == 0 &&
            conditions.evaluate(70, owner_frame, true).has_hint &&
            conditions.evaluate(70, owner_frame, true).witness.rule_index == 1,
        "Explanation must select the first relevant failed hint without changing gameplay truth");

    const auto empty = world.create_item(catalog.item_slot(2), home, 1, 0);
    const auto empty_id = world.read().item_id(empty);
    const FrameFacts empty_frame{population,   SelfReceipt{world.read(), empty},
                                 empty_id,     BoardLocation{home, 0, 0},
                                 world.read(), author};
    const auto missing = conditions.evaluate(40, empty_frame, true);
    require(!missing.active && missing.has_hint && missing.witness.group_uid == 41 &&
                missing.witness.rule_index == 2 &&
                conditions.evaluate(40, empty_frame, false).witness.rule_index == 1,
            "Missing numeric receipts must reject the entire Condition before OR/NOT and retain "
            "hint priority");

    require(
        conditions.evaluate(60, owner_frame).active && conditions.evaluate(61, owner_frame).active,
        "Typed grid and occupancy-mask Pattern paths must both read pinned population occupancy");
    const auto near = world.create_item(author.slot, home, 0, 1);
    const FrameFacts current_frame{world.read(), {},    owner_id, BoardLocation{home, 0, 0},
                                   world.read(), author};
    require(conditions.evaluate(80, current_frame).active &&
                !conditions.evaluate(80, owner_frame).active,
            "Local far-range queries must include adjacent group members and exclude later "
            "population births");
    static_cast<void>(near);

    bool rejected = false;
    const FrameFacts missing_frame{population, {}, newborn_id, {}, world.read(), author};
    try {
        static_cast<void>(conditions.evaluate(50, missing_frame));
    } catch (const Failure &failure) {
        rejected = failure.tag() == FailureTag::condition &&
                   failure.data().at("reason") == "missing-subject" &&
                   failure.data().at("counterUid") == 999;
    }
    require(rejected, "Missing Self admission must precede missing Counter catalogue admission");
    rejected = false;
    try {
        static_cast<void>(conditions.evaluate(51, missing_frame));
    } catch (const Failure &failure) {
        rejected = failure.tag() == FailureTag::condition &&
                   failure.data().at("reason") == "missing-group" &&
                   failure.data().at("groupUid") == 999 && failure.data().at("ruleSetUid") == 52 &&
                   failure.data().at("ruleIndex") == 1;
    }
    require(
        rejected,
        "A static selector failure must precede missing origin even in a short-circuited OR body");
    rejected = false;
    const FrameFacts invalid_origin{
        population, {}, owner_id, BoardLocation{home, 1ULL << 40U, 0}, world.read(), author};
    try {
        static_cast<void>(conditions.evaluate(60, invalid_origin));
    } catch (const Failure &failure) {
        rejected = failure.data().at("reason") == "invalid-origin";
    }
    require(
        rejected,
        "Origin admission must reject wide raw coordinates before a grid or signed-offset read");

    const auto condition_slot = catalog.item_at(author.slot).conditions.front();
    require(conditions.evaluate(CatalogReference{30, condition_slot}, owner_frame).active,
            "Compiled gates must enter the same executor through their direct immutable address");

    const auto edges = world.initialize_space(catalog.space_slot(102), 0);
    const auto first = world.create_item(author.slot, edges, 0, 0);
    static_cast<void>(world.create_item(author.slot, edges, 1, 0));
    const auto last = world.create_item(author.slot, edges, 63, 63);
    static_cast<void>(world.create_item(author.slot, edges, 62, 63));
    const FrameFacts first_edge{
        world.read(), {},    world.read().item_id(first), BoardLocation{edges, 0, 0},
        world.read(), author};
    const FrameFacts last_edge{
        world.read(), {},    world.read().item_id(last), BoardLocation{edges, 63, 63},
        world.read(), author};
    require(
        conditions.evaluate(90, first_edge).active && conditions.evaluate(91, last_edge).active &&
            conditions.evaluate(92, first_edge).active && conditions.evaluate(93, last_edge).active,
        "Mask and typed Patterns must retain exact 0/63 occupants and off-Board emptiness");
    require(conditions.evaluate(94, first_edge).active &&
                !conditions.evaluate(95, first_edge).active &&
                conditions.evaluate(96, first_edge).active &&
                !conditions.evaluate(97, first_edge).active,
            "Valid repeated Pattern offsets must use the last authored mask or typed selector");
}
