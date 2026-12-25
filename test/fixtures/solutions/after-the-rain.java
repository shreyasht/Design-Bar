class Solution {
    public long waterLeft(int[] roofs) {
        int left = 0;
        int right = roofs.length - 1;
        int highestLeft = 0;
        int highestRight = 0;
        long water = 0;
        while (left < right) {
            if (roofs[left] < roofs[right]) {
                highestLeft = Math.max(highestLeft, roofs[left]);
                water += highestLeft - roofs[left++];
            } else {
                highestRight = Math.max(highestRight, roofs[right]);
                water += highestRight - roofs[right--];
            }
        }
        return water;
    }
}
