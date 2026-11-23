#pragma once

#include <memory>
#include <string_view>

namespace serakki::session {

struct Session;

/*
 * Opens a Session from a host's SKB3 Construct. It keeps the compiled Config
 * alive for the Runtime and its working buffers. A fresh Session starts with
 * the supplied seed. A restored Session resumes the saved Runtime, random
 * stream, identity cursor and publication sequence.
 */
[[nodiscard]] std::unique_ptr<Session> create(std::string_view bytes);

}
