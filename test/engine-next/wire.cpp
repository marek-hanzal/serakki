#include "game_error/error/failure.hpp"
#include "receipt/service/receipt_arena.hpp"
#include "session/schema/identity.hpp"
#include "wire/service/binary_reply.hpp"
#include "wire/service/json_bytes.hpp"
#include "world/service/world.hpp"
#include <array>
#include <cmath>
#include <cstring>
#include <stdexcept>

namespace {
void require(bool condition, const char *message) {
    if (!condition)
        throw std::runtime_error(message);
}

void binary_reply_layout() {
    using namespace serakki::next;
    const Catalog catalog(nlohmann::ordered_json::parse(R"({"items":{},"spaces":[
      {"uid":100,"width":1,"height":1,"board":[]}],"start":{
      "time":0,"currentSpaceUid":100,"initialSpaceUids":[100]}})"));
    IdentityIssuer issuer;
    World world(catalog, issuer);
    ReceiptArena arena;
    std::vector<std::uint32_t> published;
    JsonBytes output;
    BinaryReplyWriter writer(output);
    CommandResult result;
    writer.reply(last_identity, 0, published, arena, world.read(), result, nullptr);
    const std::array<unsigned char, 27> empty{0x53, 0x4b, 0x42, 0x31, 0x00, 0xff, 0xff,
                                              0xff, 0xff, 0xff, 0xff, 0x3f, 0x43};
    require(output.view().size() == empty.size() &&
                std::memcmp(output.view().data(), empty.data(), empty.size()) == 0,
            "SKB1 empty reply lost fixed field widths, little endian order or safe53 exactness");
    const auto retained = std::string(output.view());
    output.complete();
    const auto completed = output.last_completed();
    output.clear();
    writer.reply(0, 0, published, arena, world.read(), result, nullptr, -0.0);
    require(output.view().size() == 35 && output.view()[4] == 1 &&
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
    require(bytes.size() > 93 && bytes[21] == 1 && bytes[25] == 10 && bytes[42] == 7 &&
                bytes.substr(79, 8) == std::string_view("\0\0\0\0\0\0\0\0", 8) && bytes[87] == 0 &&
                bytes[88] == 6 && bytes[89] == 7,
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
    require(output.view()[25] == 1 && output.view()[26] == 6 &&
                output.view().find(negative_zero) != std::string_view::npos &&
                output.view().find("__proto__") != std::string_view::npos &&
                output.view().find("š") != std::string_view::npos &&
                retained.size() == empty.size(),
            "Cold counted error traversal lost nested values, raw UTF-8 keys or F64 negative zero");
    writer.release();
}
} // namespace

void run_wire_tests() {
    binary_reply_layout();
    using namespace serakki::next;
    const auto parsed = parse_numeric_json(R"({"x":[-0,1e-0,-1E-0,-0.0],"text":"-0"})");
    const auto &numbers = parsed.at("x");
    require(std::signbit(numbers.at(0).get<double>()) && numbers.at(1) == 1 &&
                numbers.at(2) == -1 && std::signbit(numbers.at(3).get<double>()) &&
                parsed.at("text") == "-0",
            "Numeric ingress confused negative zero with an exponent or string");
    const auto ordered = parse_numeric_json(R"({"z":1,"10":2,"2":3,"01":4,"4294967295":5,"a":6})");
    require(ordered.dump() == R"({"2":3,"10":2,"z":1,"01":4,"4294967295":5,"a":6})",
            "Numeric record keys did not use JavaScript enumeration order");
    bool refused = false;
    try {
        static_cast<void>(parse_numeric_json(std::string("\"\xc0\xaf\"", 4)));
    } catch (const Failure &failure) {
        refused = failure.code() == FailureCode::message;
    }
    require(refused, "Malformed UTF-8 crossed numeric JSON admission");
    JsonBytes output;
    output.raw("[");
    output.number(-0.0);
    output.character(',');
    output.integer(last_identity);
    output.raw("]");
    const auto encoded = parse_numeric_json(output.view());
    require(std::signbit(encoded.at(0).get<double>()) && encoded.at(1) == last_identity,
            "Byte writer lost signed zero or safe-integer exactness");
    const auto retained = std::string(output.view());
    output.complete();
    const auto completed = output.last_completed();
    output.clear();
    output.value(ordered);
    require(completed.bytes == retained.size() && parse_numeric_json(retained) == encoded,
            "Reused output capacity changed completed consumer bytes");
}
