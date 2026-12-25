import java.util.*;

class Suggestions {
    private final String[] sorted;

    public Suggestions(String[] searches) {
        sorted = searches.clone();
        Arrays.sort(sorted);
    }

    public List<String> suggest(String typed) {
        int at = Arrays.binarySearch(sorted, typed);
        if (at < 0) at = -at - 1;
        List<String> found = new ArrayList<>();
        while (found.size() < 3 && at < sorted.length && sorted[at].startsWith(typed)) found.add(sorted[at++]);
        return found;
    }
}
