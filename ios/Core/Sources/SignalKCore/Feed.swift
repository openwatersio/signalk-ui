/// A boat's data as it changes: the server's whole tree, then every update after it.
public struct Feed: Sendable {
    public private(set) var data = BoatData()
    /// Each path's metadata as the stream sends it, with display units for whoever is signed in. The server sends it once
    /// per connection, so it is kept while nothing reads the data. Its units win over the tree's, which can be those of
    /// the first person to ask after the server started.
    private var meta: [String: Meta] = [:]
    /// What has come while the tree is being read, and when. The tree can be older than it.
    private var since: [(delta: Delta, at: Double)]?

    public init() {}

    /// A new connection is sent each path's metadata again.
    public mutating func forgetMeta() { meta = [:] }

    public mutating func keepMeta(_ delta: Delta) {
        for update in delta.updates {
            for (path, fields) in update.meta {
                meta[path] = Meta((meta[path]?.fields ?? JSON.Object()).merging(fields))
            }
        }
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
        for (path, meta) in meta { if let units = meta.fields["displayUnits"] { data.setDisplayUnits(units, at: path) } }
        for (delta, at) in since ?? [] { data.apply(delta, now: at, meta: meta) }
        since = nil
    }
}
