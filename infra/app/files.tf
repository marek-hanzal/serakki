locals {
  source_directory      = abspath("${path.module}/../..")
  application_directory = "${local.source_directory}/@web/.out/build/client"
  content_types = {
    html  = "text/html"
    js    = "text/javascript"
    mjs   = "text/javascript"
    wasm  = "application/wasm"
    css   = "text/css"
    json  = "application/json"
    map   = "application/json"
    avif  = "image/avif"
    ogg   = "audio/ogg"
    png   = "image/png"
    jpg   = "image/jpeg"
    jpeg  = "image/jpeg"
    svg   = "image/svg+xml"
    webp  = "image/webp"
    ico   = "image/x-icon"
    woff  = "font/woff"
    woff2 = "font/woff2"
    txt   = "text/plain"
    md    = "text/markdown"
    xml   = "application/xml"
  }
  files = {
    for key in fileset(local.application_directory, "**") : key => {
      source       = "@web/.out/build/client/${key}"
      sha256       = filesha256("${local.application_directory}/${key}")
      content_type = lookup(local.content_types, reverse(split(".", key))[0], "application/octet-stream")
    }
  }
}
