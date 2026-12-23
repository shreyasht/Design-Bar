import java.util.*;

class Solution {
    public int fewestStamps(int[] stamps, int postage) {
        int[] fewest = new int[postage + 1];
        Arrays.fill(fewest, postage + 1);
        fewest[0] = 0;
        for (int p = 1; p <= postage; p++) {
            for (int s : stamps) if (s <= p) fewest[p] = Math.min(fewest[p], fewest[p - s] + 1);
        }
        return fewest[postage] > postage ? -1 : fewest[postage];
    }
}
