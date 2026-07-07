"""Pure-Python Levenshtein distance stub for environments where the
native editdistance package cannot be compiled (e.g. Python 3.14
without MSVC build tools).

Installed automatically by setup logic when the native package
is unavailable.
"""


def eval(s1: str, s2: str) -> int:
    """Compute Levenshtein (edit) distance between two strings."""
    len1, len2 = len(s1), len(s2)
    dp = list(range(len2 + 1))
    for i in range(1, len1 + 1):
        prev = dp[0]
        dp[0] = i
        for j in range(1, len2 + 1):
            temp = dp[j]
            cost = 0 if s1[i - 1] == s2[j - 1] else 1
            dp[j] = min(prev + cost, dp[j] + 1, dp[j - 1] + 1)
            prev = temp
    return dp[len2]
