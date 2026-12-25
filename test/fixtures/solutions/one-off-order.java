import java.util.*;

class Solution {
    public int firstOneOff(int[] orders) {
        Map<Integer, Integer> counts = new HashMap<>();
        for (int c : orders) counts.merge(c, 1, Integer::sum);
        for (int c : orders) if (counts.get(c) == 1) return c;
        return -1;
    }
}
