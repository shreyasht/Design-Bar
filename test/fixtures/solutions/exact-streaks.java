import java.util.*;

class Solution {
    public long countRuns(int[] days, int target) {
        Map<Long, Integer> seen = new HashMap<>();
        seen.put(0L, 1);
        long sum = 0;
        long runs = 0;
        for (int day : days) {
            sum += day;
            runs += seen.getOrDefault(sum - target, 0);
            seen.merge(sum, 1, Integer::sum);
        }
        return runs;
    }
}
