import java.util.*;

class Solution {
    public int longestFresh(int[] songs) {
        Map<Integer, Integer> last = new HashMap<>();
        int best = 0;
        int from = 0;
        for (int i = 0; i < songs.length; i++) {
            Integer before = last.put(songs[i], i);
            if (before != null && before >= from) from = before + 1;
            best = Math.max(best, i - from + 1);
        }
        return best;
    }
}
