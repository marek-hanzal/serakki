#include "game_error/error/failure.hpp"
#include "receipt/service/receipt_arena.hpp"
#include "session/schema/identity.hpp"
#include "session/service/engine.hpp"
#include "wire/service/binary_reply.hpp"
#include "wire/service/wire_bytes.hpp"
#include "world/service/world.hpp"
#include <array>
#include <bit>
#include <cmath>
#include <cstring>
#include <limits>
#include <stdexcept>

namespace {
void require(bool condition, const char *message) {
    if (!condition)
        throw std::runtime_error(message);
}

void binary_reply_layout() {
    using namespace serakki;
    const Catalog catalog(nlohmann::ordered_json::parse(R"({"items":{},"spaces":[
      {"uid":100,"width":1,"height":1,"board":[]}],"start":{
      "time":0,"currentSpaceUid":100,"initialSpaceUids":[100]}})"));
    IdentityIssuer issuer;
    World world(catalog, issuer);
    ReceiptArena arena;
    std::vector<std::uint32_t> published;
    WireBytes output;
    BinaryReplyWriter writer(output);
    CommandResult result;
    writer.reply(last_identity, 0, published, arena, world.read(), result, nullptr);
    const std::array<unsigned char, 28> empty{0x53, 0x4b, 0x42, 0x32, 0x01, 0x00, 0xff,
                                              0xff, 0xff, 0xff, 0xff, 0xff, 0x3f, 0x43};
    require(output.view().size() == empty.size() &&
                std::memcmp(output.view().data(), empty.data(), empty.size()) == 0,
            "SKB2 compact reply lost fixed field widths, little endian order or safe53 exactness");
    const auto retained = std::string(output.view());
    output.complete();
    const auto completed = output.last_completed();
    output.clear();
    writer.reply(0, 0, published, arena, world.read(), result, nullptr, -0.0);
    require(output.view().size() == 36 && output.view()[5] == 1 &&
                static_cast<unsigned char>(output.view().back()) == 0x80 &&
                completed.bytes == retained.size(),
            "Binary reply normalized signed zero or invalidated the completed output boundary");

    CapturedItem captured{
        last_identity, 3, 4, 10, {1, 2, 3}, std::vector<NamedCounter>{}, std::vector<NamedPhase>{}};
    const auto terminal = arena.capture(std::move(captured));
    published.push_back(arena.append<RemovalRecord>(RemovalRecord{terminal}));
    result = TerminalResult{terminal};
    output.clear();
    writer.reply(0, last_identity, published, arena, world.read(), result, nullptr);
    const auto bytes = output.view();
    require(bytes.size() > 94 && bytes[22] == 1 && bytes[26] == 10 && bytes[43] == 7 &&
                bytes.substr(80, 8) == std::string_view("\0\0\0\0\0\0\0\0", 8) && bytes[88] == 0 &&
                bytes[89] == 6 && bytes[90] == 7,
            "Removal must use packed Item fields; terminal result must use a counted object with "
            "actual empty receipts");
    published.clear();
    const Failure failure(
        FailureTag::condition,
        {{"nested", nlohmann::ordered_json::array({false, nullptr, -0.0, {{"__proto__", "š"}}})}},
        "Codec error fixture");
    output.clear();
    writer.reply(0, 0, published, arena, world.read(), result, &failure);
    const std::string_view negative_zero("\x03\x00\x00\x00\x00\x00\x00\x00\x80", 9);
    require(output.view()[26] == 1 && output.view()[27] == 6 &&
                output.view().find(negative_zero) != std::string_view::npos &&
                output.view().find("__proto__") != std::string_view::npos &&
                output.view().find("š") != std::string_view::npos &&
                output.view().find("Codec error fixture") == std::string_view::npos &&
                output.view().find("domainData") == std::string_view::npos &&
                retained.size() == empty.size(),
            "Cold counted error traversal lost nested values, raw UTF-8 keys or F64 negative zero");
    writer.release();
}
using namespace serakki;
using Json = nlohmann::ordered_json;

std::string generic(std::initializer_list<unsigned char> body) {
    std::string bytes("\x53\x4b\x42\x32\0", 5);
    for (const auto byte : body)
        bytes.push_back(static_cast<char>(byte));
    return bytes;
}

void rejects(std::string_view bytes) {
    bool refused = false;
    try {
        static_cast<void>(BinaryReplyWriter::read(bytes));
    } catch (const Failure &failure) {
        refused = failure.code() == FailureCode::message;
    }
    require(refused, "Malformed bytes crossed SKB2 admission");
}

void generic_values() {
    WireBytes output;
    BinaryReplyWriter writer(output);
    const Json fixed = Json::array({nullptr, false, true, -0.0, "š", {{"x", Json::array()}}});
    writer.value_message(fixed);
    const auto expected_bytes =
        generic({5, 6, 0,    0,    0, 0, 1, 2, 3, 0, 0, 0, 0, 0,   0, 0, 0x80, 4, 2, 0,
                 0, 0, 0xc5, 0xa1, 6, 1, 0, 0, 0, 1, 0, 0, 0, 'x', 5, 0, 0,    0, 0});
    require(output.view() == expected_bytes && BinaryReplyWriter::read(expected_bytes) == fixed,
            "SKB2 generic tags, counts, UTF-8 or little-endian F64 changed");
    for (std::size_t size = 0; size < expected_bytes.size(); ++size)
        rejects(std::string_view(expected_bytes).substr(0, size));
    output.clear();
    const Json source{{"z", -0.0},
                      {"10", 2},
                      {"2", 3},
                      {"01", 4},
                      {"4294967295", 5},
                      {"a", Json::array({false, true, nullptr, last_identity, "š",
                                         std::string("\xef\xbb\xbf", 3), std::string("\0", 1)})},
                      {"__proto__", {{"safe", true}}}};
    writer.value_message(source);
    const auto retained = std::string(output.view());
    const auto decoded = BinaryReplyWriter::read(retained);
    const std::vector<std::string> expected{"2", "10", "z", "01", "4294967295", "a", "__proto__"};
    std::vector<std::string> keys;
    for (const auto &entry : decoded.items())
        keys.push_back(entry.key());
    require(keys == expected && std::signbit(decoded.at("z").get<double>()) &&
                decoded.at("a") == source.at("a") &&
                decoded.at("__proto__") == source.at("__proto__"),
            "Generic values lost JS key order, signed zero, safe53, UTF-8/BOM/NUL or own prototype "
            "key");
    output.complete();
    const auto completed = output.last_completed();
    output.clear();
    writer.begin_value();
    writer.object(2);
    writer.text("same");
    writer.integer_value(1);
    writer.text("same");
    writer.integer_value(2);
    require(BinaryReplyWriter::read(output.view()).at("same") == 2 &&
                completed.bytes == retained.size() && BinaryReplyWriter::read(retained) == decoded,
            "Duplicate-key last-wins semantics or completed byte ownership changed");
    Json deep;
    auto *leaf = &deep;
    for (unsigned index = 0; index < 8000; ++index) {
        *leaf = Json::array({nullptr});
        leaf = &leaf->front();
    }
    output.clear();
    writer.value_message(deep);
    const auto traversed = BinaryReplyWriter::read(output.view());
    const auto *entry = &traversed;
    for (unsigned index = 0; index < 8000; ++index) {
        require(entry->is_array() && entry->size() == 1, "Deep generic array lost a frame");
        entry = &entry->front();
    }
    require(entry->is_null(), "Deep generic traversal lost its leaf");
    writer.release();
    output.release();
    require(output.view().empty() && output.last_completed().bytes == 0,
            "Wire release retained a completed response");
}

void malformed_values() {
    const auto valid = generic({6, 1, 0, 0, 0, 1, 0, 0, 0, 'x', 2});
    for (std::size_t size = 0; size < valid.size(); ++size)
        rejects(std::string_view(valid).substr(0, size));
    rejects(valid + std::string(1, '\0'));
    rejects("{\"op\":\"game.start\"}");
    auto old = generic({0});
    old[3] = '1';
    rejects(old);
    auto command = generic({0});
    command[4] = 1;
    rejects(command);
    auto unknown = generic({0});
    unknown[4] = 2;
    rejects(unknown);
    rejects(generic({7}));
    rejects(generic({4, 255, 255, 255, 255}));
    rejects(generic({5, 255, 255, 255, 255}));
    rejects(generic({6, 255, 255, 255, 255}));
    rejects(generic({4, 2, 0, 0, 0, 0xc0, 0xaf}));
    rejects(generic({4, 3, 0, 0, 0, 0xed, 0xa0, 0x80}));
    rejects(generic({4, 4, 0, 0, 0, 0xf4, 0x90, 0x80, 0x80}));
    rejects(generic({6, 1, 0, 0, 0, 2, 0, 0, 0, 0xc0, 0xaf, 0}));
    for (const auto value :
         {std::numeric_limits<double>::infinity(), -std::numeric_limits<double>::infinity(),
          std::numeric_limits<double>::quiet_NaN()}) {
        auto bytes = generic({3});
        const auto bits = std::bit_cast<std::uint64_t>(value);
        for (unsigned shift = 0; shift < 64; shift += 8)
            bytes.push_back(static_cast<char>((bits >> shift) & 255U));
        rejects(bytes);
    }
}

void error_projection() {
    const Failure item(FailureTag::item, {{"itemId", 42}}, "Internal diagnostic only");
    require(item.wire() == Json{{"code", 0x00060002}, {"itemId", 42}} &&
                item.wire_code() == static_cast<std::uint32_t>(FailureWireCode::item_not_found),
            "Typed errors must expose one stable code and flat references");
    const Failure generic_error(FailureCode::runtime, "Internal runtime diagnostic");
    require(generic_error.wire() == Json{{"code", 0x00020001}},
            "Generic error wire leaked internal text or changed its stable code");
    const Failure empty(FailureTag::cheat_mode, Json::object(), "Internal cheats diagnostic");
    require(empty.wire() == Json{{"code", 0x00030002}},
            "An empty typed error changed its wire shape");
    for (const auto &data :
         std::array<Json, 3>{Json{{"code", "collision"}}, Json::array(), nullptr}) {
        bool refused = false;
        try {
            static_cast<void>(Failure(FailureTag::item, data, "Internal defect").wire());
        } catch (const std::logic_error &) {
            refused = true;
        }
        require(refused,
                "Nonobject data or a reserved error code collision was silently projected");
    }
}

void binary_engine_ingress() {
    // JSON here is only an authored internal test fixture. Every transport edge
    // below uses the same binary reader/writer as the Node boundary.
    const auto input = Json::parse(R"({"config":{"items":{},"spaces":[
      {"uid":100,"width":1,"height":1,"board":[]}],"start":{
      "time":0,"currentSpaceUid":100,"initialSpaceUids":[100]}},
      "preferences":{"simpleMode":false,"cheats":false},
      "initial":{"kind":"new","random":[1,2,3,4]}})");
    WireBytes bytes;
    BinaryReplyWriter writer(bytes);
    writer.value_message(input);
    auto engine = Engine::create(BinaryReplyWriter::read(bytes.view()));
    bytes.clear();
    writer.value_message({{"op", "game.acknowledgeEntry"}, {"payload", Json::object()}});
    engine->execute(BinaryReplyWriter::read(bytes.view()));
    bytes.clear();
    engine->append_snapshot(writer);
    const auto snapshot = BinaryReplyWriter::read(bytes.view());
    require(snapshot.at("sequence") == 1 && snapshot.at("state").at("entrySeen") == true &&
                snapshot.at("random") == Json::array({1, 2, 3, 4}),
            "Binary constructor/command ingress or direct typed snapshot changed engine semantics");
    bytes.clear();
    writer.value_message(engine->diagnostics());
    require(BinaryReplyWriter::read(bytes.view()).contains("storage"),
            "Diagnostics did not use the generic SKB2 value");
}
} // namespace

void run_wire_tests() {
    binary_reply_layout();
    generic_values();
    malformed_values();
    error_projection();
    binary_engine_ingress();
}
