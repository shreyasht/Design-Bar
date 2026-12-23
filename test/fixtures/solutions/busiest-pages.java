import java.util.*;

class Solution {
    public List<String> busiest(String[] visits, int k) {
        Map<String, Integer> counts = new HashMap<>();
        for (String v : visits) counts.merge(v, 1, Integer::sum);
        List<String> pages = new ArrayList<>(counts.keySet());
        pages.sort((a, b) -> counts.get(a).equals(counts.get(b)) ? a.compareTo(b) : counts.get(b) - counts.get(a));
        return pages.subList(0, k);
    }
}
