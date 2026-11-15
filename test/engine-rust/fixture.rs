use serde_json::{Value, json};

/// The shared fixture is authored current-format content. This producer removes
/// presentation data before native admission; it never translates IDs or schemas.
pub fn core(source: Value) -> Value {
    fn pick(source: &Value, keys: &[&str]) -> Value {
        Value::Object(
            keys.iter()
                .filter_map(|key| source.get(key).map(|value| ((*key).into(), value.clone())))
                .collect(),
        )
    }
    fn condition(node: &Value) -> Value {
        let mut result = node.clone();
        let object = result
            .as_object_mut()
            .expect("Authored Condition node is an object");
        let has_hint = object.remove("hint").is_some();
        object.remove("title");
        if node["type"] == "group" {
            object.insert(
                "children".into(),
                node["children"]
                    .as_array()
                    .expect("Authored Group children are an array")
                    .iter()
                    .map(condition)
                    .collect(),
            );
        } else {
            object.insert("hasHint".into(), Value::Bool(has_hint));
        }
        result
    }
    let mut config = pick(&source, &["start"]);
    for key in ["groups", "counters"] {
        config[key] = source[key]
            .as_array()
            .expect("Fixture catalog is an array")
            .iter()
            .map(|entry| pick(entry, &["uid"]))
            .collect();
    }
    config["items"] = Value::Object(source["items"].as_object().expect("Fixture Items form a numeric record").iter().map(|(uid, item)| {
        let mut result = pick(item, &["uid", "groups", "counters", "interval", "interactions"]);
        if let Some(conditions) = item["conditions"].as_array() {
            result["conditions"] = conditions.iter().map(|entry| json!({"uid":entry["uid"],"root":condition(&entry["root"])})).collect();
        }
        if let Some(lines) = item["production"]["lines"].as_array() {
            result["production"] = json!({"lines":lines.iter().map(|line| pick(line, &["uid","input","runtimeMs","available","runWhile","visible","outcome"])).collect::<Vec<_>>()});
        }
        (uid.clone(), result)
    }).collect());
    config["spaces"] = source["spaces"]
        .as_array()
        .expect("Fixture Spaces are an array")
        .iter()
        .map(|space| {
            pick(
                space,
                &["uid", "width", "height", "mask", "board", "atmosphereUid"],
            )
        })
        .collect();
    config["atmospheres"] = source.get("atmospheres").and_then(Value::as_array).into_iter().flatten().map(|atmosphere| {
        json!({"uid":atmosphere["uid"],"lighting":{"phases":atmosphere["lighting"]["phases"].as_array().into_iter().flatten().map(|phase| pick(phase, &["uid","time"])).collect::<Vec<_>>()}})
    }).collect();
    if let Some(music) = source.get("music") {
        config["music"] = pick(music, &["defaultPlaylistUid"]);
        config["music"]["playlists"] = Value::Object(
            music["playlists"]
                .as_object()
                .expect("Playlist catalog is a numeric record")
                .keys()
                .map(|uid| (uid.clone(), json!({})))
                .collect(),
        );
    }
    config
}
