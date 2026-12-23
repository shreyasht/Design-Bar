import java.util.*;

class Solution {
    public int[][] busyBlocks(int[][] meetings) {
        Arrays.sort(meetings, (a, b) -> Integer.compare(a[0], b[0]));
        List<int[]> blocks = new ArrayList<>();
        for (int[] m : meetings) {
            int[] last = blocks.isEmpty() ? null : blocks.get(blocks.size() - 1);
            if (last != null && m[0] <= last[1]) last[1] = Math.max(last[1], m[1]);
            else blocks.add(m.clone());
        }
        return blocks.toArray(new int[0][]);
    }
}
