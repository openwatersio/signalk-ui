/// A boat's data as it changes: the server's whole tree, then every update after it.
public struct Feed: Sendable {
    public private(set) var data = BoatData()
    /// Each path's metadata as the stream sends it, with display units for whoever is signed in. The server sends it once
    /// per connection, so it is kept while nothing reads the data. Its units win over the tree's, which can be those of
    /// the first person to ask after the server started.
    private var meta: [String: Meta] = [:]
    /// What has come while the tree is being read, and when. The tree can be older than it.
    private var since: [(delta: Delta, at: Double)]?
    /// How often each path's metadata has changed, so an answer that was overtaken can be told.
    private var changes: [String: Int] = [:]
    private var partUnits: [String: DisplayUnits] = [:]

    public init() {}

    /// A new connection is sent each path's metadata again.
    public mutating func forgetMeta() {
        meta = [:]
    }

    public func metaChanges(at path: String) -> Int { changes[path] ?? 0 }

    public mutating func keepMeta(_ delta: Delta) {
        for update in delta.updates {
            for (path, fields) in update.meta {
                let all = Meta(fields, from: update.source, after: meta[path])
                if meta[path] != all { changes[path, default: 0] += 1 }
                meta[path] = all
            }
        }
    }

    /// Takes all the server has for a path, in place of what was here.
    public mutating func setMeta(_ all: Meta, at path: String) {
        if meta[path] != all { changes[path, default: 0] += 1 }
        meta[path] = all
        data.setMeta(all, at: path)
    }

    public mutating func prefer(_ units: [String: DisplayUnits]) {
        partUnits = units
        data.prefer(units)
    }

    /// Brings the data up to date, and says whether anything changed.
    @discardableResult
    public mutating func apply(_ delta: Delta, now: Double) -> Bool {
        since?.append((delta, now))
        return data.apply(delta, now: now, meta: meta)
    }

    /// Call before asking for the tree, so nothing that arrives meanwhile is lost to it.
    public mutating func startLoading() { since = [] }
    public mutating func stopLoading() { since = nil }

    /// Starts over from the server's tree, then makes the changes that came meanwhile again.
    public mutating func load(tree: JSON) {
        data = BoatData(tree: tree)
        data.prefer(partUnits)
        for (path, meta) in meta { if let units = meta.fields["displayUnits"] { data.setDisplayUnits(units, at: path) } }
        for (delta, at) in since ?? [] { data.apply(delta, now: at, meta: meta) }
        since = nil
    }
}
