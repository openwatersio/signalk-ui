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

    /// Where the server has one file. Everything but letters, digits and `-_.!~*'()` is escaped, as the web escapes it.
    public static func path(of name: String) -> String {
        var plain = CharacterSet.alphanumerics
        plain.insert(charactersIn: "-_.!~*'()")
        return listPath + (name.addingPercentEncoding(withAllowedCharacters: plain) ?? name)
    }
}
