import java.util.*;

class Solution {
    public int countWaves(int n, int[][] rules) {
        List<List<Integer>> next = new ArrayList<>();
        for (int i = 0; i < n; i++) next.add(new ArrayList<>());
        int[] waiting = new int[n];
        for (int[] rule : rules) {
            next.get(rule[0]).add(rule[1]);
            waiting[rule[1]]++;
        }
        List<Integer> wave = new ArrayList<>();
        for (int i = 0; i < n; i++) if (waiting[i] == 0) wave.add(i);
        int waves = 0;
        int released = 0;
        while (!wave.isEmpty()) {
            waves++;
            released += wave.size();
            List<Integer> after = new ArrayList<>();
            for (int s : wave) for (int t : next.get(s)) if (--waiting[t] == 0) after.add(t);
            wave = after;
        }
        return released == n ? waves : -1;
    }
}
