using System;

namespace XPost.Application.Marketing;

public static class GscInspectionLabels
{
    public static (string StatusLabel, string ReasonLabel) Map(bool isIndexed, string coverageState, string indexingState, string pageFetchState)
    {
        var cov = coverageState ?? "";
        var idx = indexingState ?? "";
        var fetch = pageFetchState ?? "";

        var status = isIndexed ? "Indexed" : "Not Indexed";
        var reason = isIndexed ? "—" : MapReason(cov, idx, fetch);
        return (status, reason);
    }

    private static string MapReason(string cov, string idx, string fetch)
    {
        if (cov.Contains("Duplicate", StringComparison.OrdinalIgnoreCase))
            return "Duplicate";
        if (cov.Contains("Soft 404", StringComparison.OrdinalIgnoreCase) || idx.Contains("Soft 404", StringComparison.OrdinalIgnoreCase))
            return "Soft 404";
        if (cov.Contains("redirect", StringComparison.OrdinalIgnoreCase) || fetch.Contains("REDIRECT", StringComparison.OrdinalIgnoreCase))
            return "Redirect";
        if (cov.Contains("Crawled", StringComparison.OrdinalIgnoreCase) && cov.Contains("not indexed", StringComparison.OrdinalIgnoreCase))
            return "Crawled – not indexed";
        if (cov.Contains("Discovered", StringComparison.OrdinalIgnoreCase) && cov.Contains("not indexed", StringComparison.OrdinalIgnoreCase))
            return "Discovered – not indexed";
        if (string.IsNullOrWhiteSpace(cov) || cov.Equals("Unknown", StringComparison.OrdinalIgnoreCase))
            return string.IsNullOrWhiteSpace(idx) ? "Unknown" : idx;
        return cov;
    }
}
