class Solution {
    public int smallestTruck(int[] weights, int days) {
        int low = 0;
        int high = 0;
        for (int w : weights) {
            low = Math.max(low, w);
            high += w;
        }
        while (low < high) {
            int middle = (low + high) / 2;
            if (trips(weights, middle) <= days) high = middle;
            else low = middle + 1;
        }
        return low;
    }

    private int trips(int[] weights, int capacity) {
        int trips = 1;
        int loaded = 0;
        for (int w : weights) {
            if (loaded + w > capacity) {
                trips++;
                loaded = 0;
            }
            loaded += w;
        }
        return trips;
    }
}
