class Solution {
    public int[] merge(int[] left, int[] right) {
        int[] all = new int[left.length + right.length];
        int l = 0;
        int r = 0;
        for (int i = 0; i < all.length; i++) {
            boolean fromLeft = r == right.length || (l < left.length && left[l] <= right[r]);
            all[i] = fromLeft ? left[l++] : right[r++];
        }
        return all;
    }
}
