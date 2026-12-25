import java.util.*;

class Solution {
    private static final int[][] NEXT = {{0, 1}, {1, 0}, {0, -1}, {-1, 0}};

    public int minutesToSpread(int[][] floor) {
        List<int[]> telling = new ArrayList<>();
        int waiting = 0;
        for (int r = 0; r < floor.length; r++) {
            for (int c = 0; c < floor[0].length; c++) {
                if (floor[r][c] == 2) telling.add(new int[] {r, c});
                if (floor[r][c] == 1) waiting++;
            }
        }
        int minutes = 0;
        while (waiting > 0 && !telling.isEmpty()) {
            List<int[]> told = new ArrayList<>();
            for (int[] desk : telling) {
                for (int[] step : NEXT) {
                    int r = desk[0] + step[0];
                    int c = desk[1] + step[1];
                    if (r < 0 || c < 0 || r == floor.length || c == floor[0].length || floor[r][c] != 1) continue;
                    floor[r][c] = 2;
                    waiting--;
                    told.add(new int[] {r, c});
                }
            }
            telling = told;
            minutes++;
        }
        return waiting == 0 ? minutes : -1;
    }
}
