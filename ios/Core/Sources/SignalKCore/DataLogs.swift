import Foundation

/// The files that connections and plugins record. The web's page is src/pages/DataLogsPage.tsx.
public enum DataLogs {
    /// The page of the web UI whose form the files go under.
    public static let address = "/settings/data-logs"
    public static let listPath = "/skServer/logfiles/"
    public static let allPath = "/skServer/ziplogs"

    /// The newest first: each file is named after the hour it holds.
    public static func listed(_ answer: JSON) -> [String]? {
        answer.array.map { $0.compactMap(\.string).sorted(by: >) }
    }

    /// Where the server has one file. It lists only files named `skserver-raw_<hour>.log`, or `.log.gz` once packed, and
    /// refuses any name with more than letters, digits, `.`, `_` and `-`, so a name goes in an address as it is.
    public static func path(of name: String) -> String { listPath + name }
}
