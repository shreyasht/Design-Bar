import java.util.*;

class Solution {
    public int[] pickTwo(int[] prices, int card) {
        Map<Integer, Integer> seen = new HashMap<>();
        for (int i = 0; i < prices.length; i++) {
            Integer other = seen.get(card - prices[i]);
            if (other != null) return new int[] {i, other};
            seen.put(prices[i], i);
        }
        return new int[0];
    }
}
