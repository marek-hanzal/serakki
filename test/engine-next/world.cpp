#include "world/service/world.hpp"
#include "catalog/service/catalog.hpp"
#include "game_error/error/failure.hpp"
#include "world/service/world_inspector.hpp"
#include <stdexcept>

namespace {
using namespace serakki::next;
void require(bool condition, const char *message) {
    if (!condition)
        throw std::runtime_error(message);
}
CounterNumber number(double value) {
    const auto admitted = CounterNumber::admit(value);
    if (!admitted)
        throw std::runtime_error("World proof received an invalid Counter number");
    return *admitted;
}
CounterReceipt observed_counter(const WorldRead &read, ItemHandle item, CatalogSlot counter) {
    const auto value = read.counter(item, counter);
    if (!value)
        throw std::runtime_error("World proof lost an expected Counter member");
    return *value;
}
nlohmann::ordered_json config() {
    return nlohmann::ordered_json::parse(R"({
      "items":{
        "1":{"uid":1,"ui":"detail","trigger":"open","groups":[20,20,21],"counters":[
          {"uid":10,"initial":5,"min":0,"max":10}],"conditions":[],"interval":[],"interactions":[]},
        "2":{"uid":2,"ui":"detail","trigger":"open","groups":[20],"conditions":[],"interval":[],"interactions":[]}},
      "spaces":[
        {"uid":100,"width":64,"height":64,"mask":[{"x":1,"y":1}],"atmosphereUid":200,"board":[]},
        {"uid":101,"width":5,"height":5,"mask":[],"atmosphereUid":200,"board":[]}],
      "counters":[{"uid":10}],"groups":[{"uid":20},{"uid":21}],
      "atmospheres":[{"uid":200,"lighting":{"phases":[]}}],
      "start":{"time":900,"currentSpaceUid":100,"initialSpaceUids":[100]}
    })");
}
} // namespace

void run_world_tests() {
    const Catalog catalog(config());
    IdentityIssuer issuer;
    World world(catalog, issuer);
    Identity home = 0, inventory = 0, nested = 0;
    ItemHandle owner, peer, child, deep;
    {
        UndoScope boot(world.memory());
        home = world.initialize_space(catalog.space_slot(100), 0);
        world.navigate(home);
        owner = world.create_item(catalog.item_slot(1), home, 0, 0);
        peer = world.create_item(catalog.item_slot(2), home, 1, 0);
        inventory = world.initialize_space(catalog.space_slot(101), world.read().item_id(owner));
        child = world.create_item(catalog.item_slot(1), inventory, 0, 0);
        nested = world.initialize_space(catalog.space_slot(101), world.read().item_id(child));
        deep = world.create_item(catalog.item_slot(2), nested, 0, 0);
        boot.commit();
    }
    require(issuer.cursor() == 13 && world.read().item_count() == 4 &&
                world.read().room_count() == 3,
            "Independent World bootstrap changed identity order or populations");
    const auto owner_id = world.read().item_id(owner);
    const auto peer_id = world.read().item_id(peer);
    const auto deep_id = world.read().item_id(deep);
    const auto counter_slot = catalog.counter_slot(10);
    const Selector any;
    const Selector first{SelectorKind::item, {1, catalog.item_slot(1)}};
    const Selector second{SelectorKind::item, {2, catalog.item_slot(2)}};
    const Selector shared{SelectorKind::group, {20, catalog.group_slot(20)}};
    const Selector owners{SelectorKind::group, {21, catalog.group_slot(21)}};
    const BoardLocation origin{home, 0, 0};
    require(world.read().population_count(any, Reach::world, origin) == 4 &&
                world.read().population_count(first, Reach::world, origin) == 2 &&
                world.read().population_count(second, Reach::world, origin) == 2 &&
                world.read().population_count(shared, Reach::world, origin) == 4 &&
                world.read().population_count(owners, Reach::world, origin) == 2 &&
                world.read().population_count(shared, Reach::board, origin) == 2 &&
                world.read().population_count(owners, Reach::board, origin) == 1,
            "Population indexes counted an authored Group occurrence twice or crossed Boards");
    require(world.read().population_count(first, Reach::self, origin) == 1 &&
                world.read().population_count(second, Reach::self, origin) == 0 &&
                world.read().population_count(shared, Reach::away, origin) == 1 &&
                world.read().population_count(owners, Reach::away, origin) == 0 &&
                world.read().population_count(any, Reach::adjacent, origin) == 1 &&
                world.read().population_count(any, Reach::two, origin) == 0,
            "Population self, far and neighborhood reaches disagree with actual grid membership");
    {
        ReadFence pinned(world.memory());
        const auto old = world.read(pinned);
        UndoScope parent(world.memory());
        require(world.change_counter(owner, counter_slot, number(2)), "Counter write was lost");
        {
            UndoScope accepted(world.memory());
            world.relocate_item(peer, {inventory, 1, 0});
            accepted.commit();
        }
        require(world.read().population_count(shared, Reach::board, origin) == 1 &&
                    world.read().population_count(shared, Reach::board, {inventory, 0, 0}) == 2 &&
                    world.read().population_count(shared, Reach::world, origin) == 4 &&
                    old.population_count(shared, Reach::board, origin) == 2 &&
                    world.before(parent).population_count(shared, Reach::board, origin) == 2,
                "Relocation changed global populations or mixed local indexes across guards");
        const auto consumed_before = issuer.cursor();
        {
            UndoScope rejected(world.memory());
            static_cast<void>(world.create_item(catalog.item_slot(2), home, 2, 0));
            require(world.change_counter(owner, counter_slot, number(-1)),
                    "Rejected Counter setup did not write");
            require(world.read().population_count(second, Reach::board, origin) == 1 &&
                        world.read().population_count(shared, Reach::world, origin) == 5,
                    "A nested birth was absent from its own population boundary");
        }
        require(issuer.cursor() == consumed_before + 3 && world.read().item_count() == 4,
                "Rejected child rewound identities or leaked an Item");
        require(observed_counter(world.read(), owner, counter_slot).value.number() == 7 &&
                    observed_counter(world.before(parent), owner, counter_slot).value.number() ==
                        5 &&
                    observed_counter(old, owner, counter_slot).value.number() == 5,
                "Counter lanes disagree across parent and pinned observations");
        require(world.read().location(peer).space == inventory &&
                    old.location(peer).space == home && old.occupant(home, 1, 0) == peer &&
                    !world.read().occupant(home, 1, 0),
                "Pinned location, membership and occupancy did not share one boundary");
        parent.rollback();
        require(world.read().location(peer).space == home &&
                    observed_counter(world.read(), owner, counter_slot).value.number() == 5 &&
                    world.read().population_count(shared, Reach::board, origin) == 2 &&
                    world.read().population_count(shared, Reach::world, origin) == 4,
                "Parent rollback lost accepted-child before-images");
    }
    {
        UndoScope attempt(world.memory());
        const auto cursor = issuer.cursor();
        bool refused = false;
        try {
            world.relocate_item(owner, {nested, 1, 0});
        } catch (const Failure &failure) {
            refused = failure.tag() == FailureTag::destination;
        }
        require(refused && issuer.cursor() == cursor && world.read().location(owner).space == home,
                "Relocation admitted a descendant Inventory cycle");
    }
    {
        ReadFence pinned(world.memory());
        const auto old = world.read(pinned);
        UndoScope attempt(world.memory());
        world.navigate(nested);
        const auto removed = world.retire_item_tree(owner);
        require(removed.items.size() == 3 && removed.items.front().id == owner_id &&
                    removed.evacuated_from == nested && removed.evacuated_to == home &&
                    world.read().room_count() == 1 && world.read().item_count() == 1,
                "Logical death failed subtree closure or exact-home evacuation");
        require(world.read().find_item(peer_id) == peer && !world.read().find_item(owner_id) &&
                    !world.read().find_item(deep_id) && !world.read().find_room(inventory),
                "Retirement left a live identity or Inventory index edge");
        require(world.read().population_count(shared, Reach::world, origin) == 1 &&
                    world.read().population_count(owners, Reach::world, origin) == 0 &&
                    world.read().population_count(any, Reach::board, {inventory, 0, 0}) == 0 &&
                    old.population_count(shared, Reach::world, origin) == 4 &&
                    old.population_count(owners, Reach::board, {inventory, 0, 0}) == 1,
                "Subtree death left population edges or altered a pinned retired room");
        const auto successor = world.create_item(catalog.item_slot(2), home, 0, 0);
        require(successor.slot == deep.slot && successor.generation != deep.generation &&
                    world.read().item_id(deep) == 0 && removed.items[2].id == deep_id &&
                    world.read().population_count(second, Reach::world, origin) == 2 &&
                    world.read().population_count(owners, Reach::world, origin) == 0,
                "Slot reuse rebound a stale generation or altered a terminal capture");
    }
    require(world.read().item_count() == 4 && world.read().room_count() == 3 &&
                world.read().find_item(owner_id) == owner &&
                world.read().find_item(deep_id) == deep &&
                world.read().population_count(shared, Reach::world, origin) == 4 &&
                world.read().population_count(owners, Reach::world, origin) == 2,
            "Subtree rollback did not restore the original live indexes");
    {
        ReadFence pinned(world.memory());
        const auto old = world.read(pinned);
        UndoScope growth(world.memory());
        std::vector<ItemHandle> created;
        created.reserve(200);
        for (std::uint16_t i = 0; i < 200; ++i)
            created.push_back(world.create_item(catalog.item_slot(2), home,
                                                static_cast<std::uint8_t>(i % 64),
                                                static_cast<std::uint8_t>(2 + i / 64)));
        for (std::size_t i = 0; i < created.size(); i += 2)
            static_cast<void>(world.retire_item_tree(created[i]));
        std::size_t count = 0;
        for (auto item = world.read().first_item(); item.slot != no_slot;
             item = world.read().next_item(item)) {
            require(world.read().find_item(world.read().item_id(item)) == item,
                    "Hash growth/backshift lost a live Item");
            ++count;
        }
        require(count == 104 && old.item_count() == 4 && old.find_item(owner_id) == owner,
                "Growth or retirement changed a pinned index root/order");
        require(world.read().population_count(shared, Reach::world, origin) == 104 &&
                    world.read().population_count(shared, Reach::board, origin) == 102 &&
                    world.read().population_count(owners, Reach::board, origin) == 1 &&
                    world.read().population_count(any, Reach::away, origin) == 101 &&
                    world.read().population_count(any, Reach::adjacent, origin) == 1 &&
                    world.read().population_count(any, Reach::two, origin) == 1 &&
                    world.read().population_count(any, Reach::adjacent_or_two, origin) == 2 &&
                    old.population_count(shared, Reach::world, origin) == 4,
                "Hash growth/backshift or local masks changed population reach facts");
        const auto fresh_room = world.initialize_space(catalog.space_slot(101), peer_id);
        static_cast<void>(world.create_item(catalog.item_slot(1), fresh_room, 0, 0));
        require(world.read().population_count(owners, Reach::board, {fresh_room, 0, 0}) == 1 &&
                    old.population_count(owners, Reach::board, {fresh_room, 0, 0}) == 0,
                "An old population substituted current facts for a newly initialized room");
    }
    require(world.read().item_count() == 4 && world.read().find_item(owner_id) == owner &&
                world.read().occupant(home, 0, 0) == owner &&
                world.read().population_count(shared, Reach::world, origin) == 4 &&
                world.read().population_count(shared, Reach::board, origin) == 2,
            "Grown index and Board pages escaped outer rollback");
    WorldInspector::inspect(world);
}
