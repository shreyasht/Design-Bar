import java.util.*;

class Solution {
    public int desksNeeded(int[][] bookings) {
        int n = bookings.length;
        int[] starts = new int[n];
        int[] ends = new int[n];
        for (int i = 0; i < n; i++) {
            starts[i] = bookings[i][0];
            ends[i] = bookings[i][1];
        }
        Arrays.sort(starts);
        Arrays.sort(ends);
        int freed = 0;
        int desks = 0;
        for (int start : starts) {
            if (ends[freed] <= start) freed++;
            else desks++;
        }
        return desks;
    }
}
