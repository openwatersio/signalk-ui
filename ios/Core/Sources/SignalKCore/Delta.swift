/// A message about what changed on a boat, or on something it hears.
public struct Delta: Sendable {
    public struct Update: Sendable {
        /// What sent it. Empty when the update doesn't say.
        public var source: String
        public var timestamp: String?
        public var values: [Value]
        public var meta: [(path: String, value: JSON.Object)]
    }

    public struct Value: Sendable {
        public var path: String
        public var value: JSON
        /// The server stopped hearing it, and sends null in its place.
        public var isTimedOut: Bool
        /// The time of the last reading before it stopped.
        public var lastTimestamp: String?
        /// What it was before it stopped, where the server says.
        public var lastValue: JSON?
    }

    public var context: String?
    public var updates: [Update]

    public init(_ json: JSON) {
        context = json["context"]?.string
        updates = (json["updates"]?.array ?? []).map { update in
            Update(
                source: update["$source"]?.string ?? Self.olderName(update["source"]),
                timestamp: update["timestamp"]?.string,
                values: (update["values"]?.array ?? []).compactMap { entry in
                    guard let path = entry["path"]?.string else { return nil }
                    return Value(
                        path: path, value: entry["value"] ?? .null, isTimedOut: isTimedOut(entry), lastTimestamp: lastTimestamp(entry),
                        lastValue: lastValue(entry))
                },
                meta: (update["meta"]?.array ?? []).compactMap { entry in
                    guard let path = entry["path"]?.string, let value = entry["value"]?.object else { return nil }
                    return (path, value)
                }
            )
        }
    }

    /// The `$source` the server would give an update that names its source the older way.
    private static func olderName(_ source: JSON?) -> String {
        [source?["label"]?.string, source?["src"]?.string ?? source?["talker"]?.string]
            .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ".")
    }
}

/// The server marks a value it stopped hearing with a state.
func isTimedOut(_ node: JSON) -> Bool { node["state"]?["timedOut"]?.bool == true }

func lastTimestamp(_ node: JSON) -> String? { isTimedOut(node) ? node["state"]?["lastValue"]?["timestamp"]?.string : nil }

func lastValue(_ node: JSON) -> JSON? { isTimedOut(node) ? node["state"]?["lastValue"]?["value"] : nil }
