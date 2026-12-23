import java.util.*;

class Solution {
    public int[] peaks(int[] load, int k) {
        int[] out = new int[load.length - k + 1];
        Deque<Integer> top = new ArrayDeque<>();
        for (int i = 0; i < load.length; i++) {
            while (!top.isEmpty() && load[top.peekLast()] <= load[i]) top.pollLast();
            top.addLast(i);
            if (top.peekFirst() <= i - k) top.pollFirst();
            if (i >= k - 1) out[i - k + 1] = load[top.peekFirst()];
        }
        return out;
    }
}
