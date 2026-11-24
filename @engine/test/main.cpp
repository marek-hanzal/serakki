#include "config/fn/compile.hpp"
#include "config/schema/config.hpp"
#include "skb3-message/schema/kind.hpp"
#include "skb3-tree/fn/root.hpp"
#include "skb3-tree/schema/tree.hpp"
#include "skb3-writer/fn/buffer.hpp"
#include "skb3-writer/fn/write.hpp"
#include "skb3/schema/writer.hpp"
#include "skb3_value.hpp"

#include <array>
#include <cstdint>
#include <cstdio>
#include <span>
#include <string_view>

namespace wire = serakki::skb3;

using serakki::config::Config;

void test_flat_map();
void test_vector();
void test_timing_wheel();
void test_skb3_roundtrip();
void test_skb3_tagged_admission();
void test_clock();
void test_counter();
void test_contact_precedence();
void test_outcome_stops_when_inventory_origin_is_destroyed(const Config &cfg);
void test_world_transactions(const Config &cfg);
void test_world_savepoint_model(const Config &cfg);
void test_world_indexes(const Config &cfg);
void test_runtime_state_rejects_inventory_cycle(const Config &cfg);
void test_construct_rejects_invalid_config(std::span<const std::uint8_t> config);
void test_session_checkpoint_replay(std::span<const std::uint8_t> config);
void test_session_item_spawn_and_remove(std::span<const std::uint8_t> config);

struct AuthoredBoardCell {
    std::uint64_t item_uid;
    std::uint64_t x;
    std::uint64_t y;
};

static serakki::skb3::Writer make_test_config(
    std::span<const AuthoredBoardCell> unopened_board = {},
    std::int64_t extra_group_uid = 82,
    std::uint64_t group_count = 64
) {
    serakki::skb3::Writer w;
    wire::writer::begin(w, serakki::skb3::message::Kind::construct);
    wire::fixture::array(w, 7);

    /* Counter and Group catalogs. The populated Groups occupy the final two indices. */
    wire::fixture::array(w, 1);
    wire::fixture::array(w, 1);
    wire::fixture::integer(w, 101);
    wire::fixture::array(w, group_count);
    const auto write_group = [&](std::uint64_t uid) {
        wire::fixture::array(w, 1);
        wire::fixture::integer(w, uid);
    };
    for (std::uint64_t index = 0; index < group_count - 2; ++index) {
        write_group(500 + index);
    }
    write_group(81);
    write_group(82);

    /* Atmosphere 30 has an empty phase list. There is no music catalog. */
    wire::fixture::array(w, 1);
    wire::fixture::array(w, 2);
    wire::fixture::integer(w, 30);
    wire::fixture::array(w, 1);
    wire::fixture::array(w, 0);
    wire::fixture::absent(w);

    const auto write_item_header = [&](std::uint64_t uid) {
        wire::fixture::array(w, 2);
        wire::fixture::integer(w, uid);
        wire::fixture::array(w, 10);
        wire::fixture::integer(w, uid);
        wire::fixture::string(w, "production");
        wire::fixture::string(w, "open");
        wire::fixture::array(w, 2);
        wire::fixture::integer(w, 50);
        wire::fixture::absent(w);
    };
    const auto write_counter_effect = [&](std::int64_t delta) {
        wire::fixture::array(w, 3);
        wire::fixture::string(w, "counter");
        wire::fixture::absent(w);
        wire::fixture::array(w, 2);
        wire::fixture::integer(w, 101);
        wire::fixture::integer(w, delta);
    };

    wire::fixture::array(w, 2);
    write_item_header(1);
    wire::fixture::array(w, 1);
    wire::fixture::integer(w, 81);
    wire::fixture::array(w, 1);
    wire::fixture::array(w, 4);
    wire::fixture::integer(w, 101);
    wire::fixture::integer(w, 5);
    wire::fixture::integer(w, 0);
    wire::fixture::integer(w, 20);
    wire::fixture::absent(w); // Conditions

    /* The Recipe reduces the Counter and the Interval increments it. */
    wire::fixture::array(w, 1);
    wire::fixture::array(w, 1);
    wire::fixture::array(w, 8);
    wire::fixture::integer(w, 301);
    wire::fixture::integer(w, 52'200);
    wire::fixture::absent(w, 4); // Recipe gates and UI override
    wire::fixture::array(w, 0);
    wire::fixture::array(w, 6);
    wire::fixture::string(w, "sequence");
    wire::fixture::absent(w, 2); // Availability and weight
    wire::fixture::array(w, 1);
    write_counter_effect(-4);
    wire::fixture::absent(w, 2); // Rolls and weighted branches

    wire::fixture::array(w, 1);
    wire::fixture::array(w, 8);
    wire::fixture::integer(w, 201);
    wire::fixture::integer(w, 300);
    wire::fixture::string(w, "sequence");
    wire::fixture::absent(w, 2);
    wire::fixture::array(w, 1);
    write_counter_effect(1);
    wire::fixture::absent(w, 3); // Rolls, weighted branches and Item contacts

    write_item_header(2);
    wire::fixture::array(w, 2);
    wire::fixture::integer(w, extra_group_uid);
    wire::fixture::integer(w, 81);
    wire::fixture::absent(w); // Initial Counters
    wire::fixture::array(w, 1);
    wire::fixture::array(w, 2);
    wire::fixture::integer(w, 401);
    wire::fixture::array(w, 4);
    wire::fixture::string(w, "range");
    wire::fixture::absent(w, 2);
    wire::fixture::array(w, 3);
    wire::fixture::array(w, 2);
    wire::fixture::array(w, 3);
    wire::fixture::string(w, "item");
    wire::fixture::integer(w, 2);
    wire::fixture::absent(w);
    wire::fixture::string(w, "close");
    wire::fixture::absent(w);
    wire::fixture::integer(w, 0);
    wire::fixture::absent(w, 3); // Production, Intervals and contacts

    wire::fixture::array(w, 2);
    constexpr std::array home_board{AuthoredBoardCell{1, 0, 0}, AuthoredBoardCell{1, 1, 0}};
    for (const std::uint64_t space_uid : {std::uint64_t{10}, std::uint64_t{11}}) {
        wire::fixture::array(w, 6);
        wire::fixture::integer(w, space_uid);
        wire::fixture::integer(w, space_uid == 11 ? 64 : 4);
        wire::fixture::integer(w, 4);
        if (space_uid == 11) {
            wire::fixture::array(w, 1);
            wire::fixture::array(w, 2);
            wire::fixture::integer(w, 1);
            wire::fixture::integer(w, 1);
        } else {
            wire::fixture::array(w, 0);
        }
        wire::fixture::integer(w, 30);
        const auto board = space_uid == 10 ? std::span<const AuthoredBoardCell>{home_board} : unopened_board;
        wire::fixture::array(w, board.size());
        for (const auto &cell : board) {
            wire::fixture::array(w, 3);
            wire::fixture::integer(w, cell.x);
            wire::fixture::integer(w, cell.y);
            wire::fixture::integer(w, cell.item_uid);
        }
    }

    wire::fixture::array(w, 3);
    wire::fixture::integer(w, 43'200'000);
    wire::fixture::integer(w, 10);
    wire::fixture::array(w, 1);
    wire::fixture::integer(w, 10);
    return w;
}

static Config compile_test_config(const serakki::skb3::Writer &writer) {
    wire::tree::Tree tree;
    wire::fixture::parse(tree, wire::writer::bytes(writer));
    return serakki::config::compile(wire::tree::root(tree));
}

int main() {
    test_flat_map();
    test_vector();
    test_timing_wheel();
    test_skb3_roundtrip();
    test_skb3_tagged_admission();
    test_clock();
    test_counter();
    test_contact_precedence();
    const std::array duplicate_cell{AuthoredBoardCell{1, 0, 0}, AuthoredBoardCell{2, 0, 0}};
    const std::array disabled_cell{AuthoredBoardCell{1, 1, 1}};
    const std::array outside_board{AuthoredBoardCell{1, 64, 0}};
    const std::array missing_item{AuthoredBoardCell{99, 0, 0}};
    test_construct_rejects_invalid_config(wire::writer::bytes(make_test_config(duplicate_cell)));
    test_construct_rejects_invalid_config(wire::writer::bytes(make_test_config(disabled_cell)));
    test_construct_rejects_invalid_config(wire::writer::bytes(make_test_config(outside_board)));
    test_construct_rejects_invalid_config(wire::writer::bytes(make_test_config(missing_item)));
    test_construct_rejects_invalid_config(wire::writer::bytes(make_test_config({}, 999)));
    test_construct_rejects_invalid_config(wire::writer::bytes(make_test_config({}, 81)));
    const auto excess_groups = make_test_config({}, 82, 65);
    test_construct_rejects_invalid_config(wire::writer::bytes(excess_groups));
    const serakki::skb3::Writer config = make_test_config();
    const Config cfg = compile_test_config(config);
    test_world_transactions(cfg);
    test_world_savepoint_model(cfg);
    test_world_indexes(cfg);
    test_runtime_state_rejects_inventory_cycle(cfg);
    test_outcome_stops_when_inventory_origin_is_destroyed(cfg);
    test_session_checkpoint_replay(wire::writer::bytes(config));
    test_session_item_spawn_and_remove(wire::writer::bytes(config));
    std::printf("All engine native tests passed.\n");
    return 0;
}
