import java.util.*;

class Solution {
    public int shortestClip(String[] scenes, String[] cast) {
        Map<String, Integer> shown = new HashMap<>();
        for (String c : cast) shown.put(c, 0);
        int missing = cast.length;
        int best = 0;
        int from = 0;
        for (int i = 0; i < scenes.length; i++) {
            if (shown.containsKey(scenes[i]) && shown.merge(scenes[i], 1, Integer::sum) == 1) missing--;
            while (missing == 0) {
                if (best == 0 || i - from + 1 < best) best = i - from + 1;
                String first = scenes[from++];
                if (shown.containsKey(first) && shown.merge(first, -1, Integer::sum) == 0) missing++;
            }
        }
        return best;
    }
}
