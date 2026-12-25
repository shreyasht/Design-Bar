import java.util.*;

class Solution {
    public List<List<String>> piles(String[] labels) {
        Map<String, List<String>> piles = new HashMap<>();
        for (String label : labels) {
            char[] letters = label.toCharArray();
            Arrays.sort(letters);
            piles.computeIfAbsent(new String(letters), k -> new ArrayList<>()).add(label);
        }
        return new ArrayList<>(piles.values());
    }
}
